-- 요청 기록 · 사람 링크 겹침(구현 넘김 확정 · 적용은 구현 단계) — 저장소 이름 후보 V7__request_ledger_and_link_dedup.sql, V6 바로 뒤. V1 ~ V6은 고치지 않는다.
-- 묶음 둘: Ⓕ 요청 기록의 결과 요지 보관 Ⓖ 사람이 이은 추적 링크의 겹침 막기
-- 한 파일 = 한 트랜잭션. 점검이 걸리면 전부 되돌려진다.
SET search_path = mlaa, public;

ALTER TABLE mlaa.trace_link NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.request_log NO FORCE ROW LEVEL SECURITY;
DO $do$
DECLARE n bigint; def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint WHERE conrelid = 'mlaa.request_log'::regclass AND conname = 'request_log_result_check';
  IF def IS NULL OR def NOT LIKE '%500%' THEN
    RAISE EXCEPTION 'request_log_result_check가 예상과 다릅니다: %', def;
  END IF;
  -- Ⓕ 요청 기록은 지금까지 쓰는 곳이 없었다. 옛 줄이 있으면 새 형식과 섞이므로 멈춘다(사람이 확인)
  SELECT count(*) INTO n FROM mlaa.request_log;
  IF n > 0 THEN
    RAISE EXCEPTION '요청 기록에 옛 줄이 % 줄 있습니다 — 새 형식과 섞이지 않게 사람이 확인한 뒤 다시 적용하십시오', n;
  END IF;
  -- Ⓖ 사람이 이은 살아 있는 링크에 겹침이 있으면 유일 색인을 못 건다 — 멈추고 수를 알린다(지우거나 합치지 않음)
  SELECT count(*) INTO n FROM (
    SELECT 1 FROM mlaa.trace_link
    WHERE from_field IS NULL AND from_item IS NULL AND to_item IS NULL AND ended_at IS NULL AND to_id IS NOT NULL AND to_pub_id IS NULL
    GROUP BY org_id, from_id, to_id, kind HAVING count(*) > 1) d;
  IF n > 0 THEN
    RAISE EXCEPTION '사람이 이은 살아 있는 추적 링크에 같은 (출발, 상대, 종류) 묶음이 % 개 겹칩니다 — 사람이 하나만 남기고 끊은 뒤 다시 적용하십시오', n;
  END IF;
END $do$;

-- ---------------------------------------------------------------- Ⓕ 요청 기록의 결과 요지 보관
-- 같은 주체 × 같은 요청 ID는 한 번만 적용하고, 다시 오면 처음 결과를 돌려준다.
-- 응답 본문을 통째로 두지 않는다 — 연산마다 정한 결과 요지(ID · 버전 · 줄 열쇠 · 건별 상태)만. 비밀값이 든 응답을 내는 연산은 대상이 아니다
ALTER TABLE mlaa.request_log DROP CONSTRAINT request_log_result_check;
ALTER TABLE mlaa.request_log
    ADD COLUMN op text CHECK (char_length(op) BETWEEN 1 AND 200),
    ADD COLUMN digest bytea CHECK (octet_length(digest) = 32),
    ADD COLUMN status integer CHECK (status BETWEEN 200 AND 299),
    ADD COLUMN done_at timestamptz,
    ADD CONSTRAINT ck_request_log__done CHECK (state <> '끝남' OR (op IS NOT NULL AND digest IS NOT NULL AND status IS NOT NULL AND result IS NOT NULL AND done_at IS NOT NULL));
COMMENT ON COLUMN mlaa.request_log.result IS '처음 결과 [DI-291] — 연산마다 정한 결과 요지(JSON). 응답 본문 전체 · 비밀값은 두지 않음';
COMMENT ON COLUMN mlaa.request_log.op IS '처음 요청의 연산 ID';
COMMENT ON COLUMN mlaa.request_log.digest IS '처음 요청 내용의 지문(SHA-256 — 연산 · 경로 값 · 정규화한 본문)';
COMMENT ON COLUMN mlaa.request_log.status IS '처음 결과의 상태 코드(성공만 남는다 — 실패한 처리는 기록과 함께 되돌려진다)';
COMMENT ON COLUMN mlaa.request_log.done_at IS '처음 결과를 남긴 시각';
-- 줄은 같은 트랜잭션에서 끝남으로만 넣는다(처리 중을 저장하지 않음) → 앱은 넣기 · 읽기만. 유지 관리 역할은 읽지 않는다
REVOKE UPDATE ON mlaa.request_log FROM mlaa_app;
REVOKE SELECT ON mlaa.request_log FROM mlaa_maintenance;

-- ---------------------------------------------------------------- Ⓖ 사람이 이은 추적 링크의 겹침 막기
-- 서버가 이미 막는 겹침(같은 출발 · 상대 · 종류의 살아 있는 사람 링크)을 동시 요청에도 DB가 막는다.
-- 빠지는 것: 칸 참조(출발 칸 있음) · 줄 링크 · 확정본 링크 · 끊은 링크. 조항(to_clause)은 묶음에 넣지 않음 — 지금 서버 겹침 검사와 같게
CREATE UNIQUE INDEX ux_trace_link__manual ON mlaa.trace_link (org_id, from_id, to_id, kind)
    WHERE from_field IS NULL AND from_item IS NULL AND to_item IS NULL AND ended_at IS NULL AND to_id IS NOT NULL AND to_pub_id IS NULL;

-- ---------------------------------------------------------------- 끝 점검
ALTER TABLE mlaa.trace_link FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.request_log FORCE ROW LEVEL SECURITY;
DO $do$
DECLARE bad text; n integer;
BEGIN
  SELECT string_agg(c.relname, ', ') INTO bad
  FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
  WHERE s.nspname = 'mlaa' AND c.relkind = 'r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
    AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema = 'mlaa' AND k.table_name = c.relname AND k.column_name = 'org_id' AND k.is_nullable = 'NO');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION '행 단위 격리가 강제되지 않은 조직 표: %', bad;
  END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'mlaa' AND table_name = 'request_log' AND column_name IN ('op', 'digest', 'status', 'done_at');
  IF n <> 4 THEN RAISE EXCEPTION '새 칸 수가 다릅니다(%/4)', n; END IF;
END $do$;
