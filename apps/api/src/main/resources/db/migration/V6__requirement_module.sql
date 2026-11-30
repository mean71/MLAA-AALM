-- 요구 모듈 보완 — 손으로 쓴 변경 파일(구현 넘김 확정 · 적용은 구현 단계) — 저장소 이름 후보 V6__requirement_module.sql. V1 ~ V5는 고치지 않는다. 바로 뒤에 V7(요청 기록 · 사람 링크 겹침)
-- 묶음 다섯: ① 담당 배정 ② 프로젝트의 공통 기능 영역 ③ 결재 요청 ④ 상위 요구 ⑤ 긴 글의 변경 요청 값
-- 한 파일 = 한 트랜잭션. 점검이 하나라도 걸리면 전부 되돌려진다(아무것도 바뀌지 않음).
-- 변경 파일용 계정(표의 주인)도 행 단위 격리를 받는다 — 옛 줄을 세는 동안만 강제를 풀고 끝에서 다시 건 것을 점검한다.
SET search_path = mlaa, public;

-- ---------------------------------------------------------------- 공통 함수
-- 넣은 뒤로는 바꾸지 못하는 칸(빈 값 → 값도 막는다). tg_write_once(빈 값 → 값 한 번 허용)와 다르다
CREATE FUNCTION mlaa.tg_fixed_after_insert() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE c text; o jsonb := to_jsonb(OLD); n jsonb := to_jsonb(NEW);
BEGIN
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF o -> c IS DISTINCT FROM n -> c THEN
      RAISE EXCEPTION '%.%: 넣은 뒤에는 바꾸지 못합니다', TG_TABLE_NAME, c USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $f$;

-- ---------------------------------------------------------------- 옛 자료 점검(고치기 전)
ALTER TABLE mlaa.trace_link NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.recheck_target NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.change_request_field NO FORCE ROW LEVEL SECURITY;
DO $do$
DECLARE n bigint; def text;
BEGIN
  -- 바꿀 제약이 V3 그대로인가(이름 · 식). 다르면 누가 손댄 것이라 멈춘다
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint WHERE conrelid = 'mlaa.trace_link'::regclass AND conname = 'trace_link_kind_check';
  IF def IS NULL OR def LIKE '%상위%' OR def NOT LIKE '%지키는 제약%' THEN
    RAISE EXCEPTION 'trace_link_kind_check가 예상과 다릅니다: %', def;
  END IF;
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint WHERE conrelid = 'mlaa.recheck_target'::regclass AND conname = 'recheck_target_via_kind_check';
  IF def IS NULL OR def LIKE '%상위%' OR def NOT LIKE '%지키는 제약%' THEN
    RAISE EXCEPTION 'recheck_target_via_kind_check가 예상과 다릅니다: %', def;
  END IF;
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint WHERE conrelid = 'mlaa.change_request_field'::regclass AND conname = 'change_request_field_new_value_check';
  IF def IS NULL OR def NOT LIKE '%4000%' THEN
    RAISE EXCEPTION 'change_request_field_new_value_check가 예상과 다릅니다: %', def;
  END IF;
  -- ⑤ 옛 변경 요청 값 가운데 JSON으로 읽히지 않는 줄 수를 알린다(멈추지 않음 — 원문을 그대로 두고 서버가 비교 · 반영을 막는다)
  SELECT count(*) INTO n FROM mlaa.change_request_field WHERE new_value IS NOT NULL AND NOT pg_input_is_valid(new_value, 'jsonb');
  IF n > 0 THEN
    RAISE NOTICE '변경 요청 값 가운데 JSON으로 읽히지 않는 줄: % (원문 보존 — 그 요청의 비교 · 반영은 서버가 막는다)', n;
  END IF;

END $do$;

-- ---------------------------------------------------------------- ① 담당 배정(LE-31)
-- 기록에 붙은 책임 구성원. 권한을 주지 않는다. 다시 정하면 옛 줄에 끊은 시각을 적고 새 줄을 넣는다(지우지 않음)
CREATE TABLE mlaa.assignment (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    target_id uuid NOT NULL,
    member_id uuid NOT NULL,
    ended_at timestamptz,
    CONSTRAINT pk_assignment PRIMARY KEY (id),
    CONSTRAINT uq_assignment__org_key UNIQUE (org_id, id)
);
COMMENT ON TABLE mlaa.assignment IS '담당 — 기록에 붙은 책임 구성원(권한을 주지 않음). 기록마다 지금 담당은 0 ~ 1';
COMMENT ON COLUMN mlaa.assignment.id IS '담당 ID [DI-185]';
COMMENT ON COLUMN mlaa.assignment.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.assignment.target_id IS '담당하는 기록 [DI-186]';
COMMENT ON COLUMN mlaa.assignment.member_id IS '담당 구성원 [DI-187]';
COMMENT ON COLUMN mlaa.assignment.ended_at IS '담당 끊은 시각 [DI-316] — 비었으면 지금 담당';
ALTER TABLE mlaa.assignment ADD CONSTRAINT fk_assignment__record_1 FOREIGN KEY (org_id, target_id) REFERENCES mlaa.record (org_id, id);  -- REL-050 기록에 담당이 붙는다
ALTER TABLE mlaa.assignment ADD CONSTRAINT fk_assignment__member_2 FOREIGN KEY (org_id, member_id) REFERENCES mlaa.member (org_id, id);  -- REL-051 구성원이 담당을 맡는다
ALTER TABLE mlaa.assignment ADD CONSTRAINT fk_assignment__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
-- 기록마다 지금 담당은 하나까지. 기록 상세 · 목록의 지금 담당 찾기도 이 색인을 쓴다
CREATE UNIQUE INDEX ux_assignment__current ON mlaa.assignment (org_id, target_id) WHERE ended_at IS NULL;
-- 끊은 시각은 한 번만 적는다(되살리기 없음 — 다시 정하면 새 줄)
CREATE TRIGGER tg_assignment__ended_once BEFORE UPDATE ON mlaa.assignment FOR EACH ROW EXECUTE FUNCTION mlaa.tg_write_once('ended_at');
GRANT SELECT, INSERT ON mlaa.assignment TO mlaa_app;
GRANT UPDATE (ended_at) ON mlaa.assignment TO mlaa_app;   -- 고칠 수 있는 칸은 끊은 시각 하나
GRANT SELECT ON mlaa.assignment TO mlaa_maintenance;
ALTER TABLE mlaa.assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.assignment FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.assignment FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- ---------------------------------------------------------------- ② 프로젝트의 공통 기능 영역
-- 프로젝트를 만들 때 함께 만든 「공통」 요구사항 문서 하나를 가리킨다. 이름이 아니라 이 칸으로 가린다. 한 번 적으면 바꾸지 못한다
ALTER TABLE mlaa.project ADD COLUMN common_area_id uuid;
COMMENT ON COLUMN mlaa.project.common_area_id IS '공통 기능 영역 — 프로젝트를 만들 때 함께 만든 요구사항 문서(폐기하지 못함). 이 칸이 생기기 전에 만든 프로젝트는 연결할 때까지 빔';
ALTER TABLE mlaa.project ADD CONSTRAINT fk_project__record_common FOREIGN KEY (org_id, common_area_id) REFERENCES mlaa.record (org_id, id);
-- 트리거(아래)는 처음 적을 때만 본다 — 유일 색인은 그와 따로 「한 기록이 두 프로젝트의 공통」을 막는 이중 방어
CREATE UNIQUE INDEX ux_project__common_area ON mlaa.project (common_area_id) WHERE common_area_id IS NOT NULL;
CREATE TRIGGER tg_project__common_area_once BEFORE UPDATE ON mlaa.project FOR EACH ROW EXECUTE FUNCTION mlaa.tg_write_once('common_area_id');
-- 가리키는 기록은 같은 프로젝트의 요구사항 문서여야 한다(넣거나 처음 적을 때 한 번 본다)
CREATE FUNCTION mlaa.tg_project_common_area() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE k text; p uuid; fresh boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    fresh := NEW.common_area_id IS NOT NULL;
  ELSE
    fresh := NEW.common_area_id IS NOT NULL AND OLD.common_area_id IS NULL;
  END IF;
  IF fresh THEN
    SELECT r.kind, r.project_id INTO k, p FROM mlaa.record r WHERE r.org_id = NEW.org_id AND r.id = NEW.common_area_id;
    IF k IS DISTINCT FROM '요구사항 문서' OR p IS DISTINCT FROM NEW.id THEN
      RAISE EXCEPTION 'project.common_area_id: 같은 프로젝트의 요구사항 문서만 공통 기능 영역이 됩니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_project__common_area_check BEFORE INSERT OR UPDATE OF common_area_id ON mlaa.project FOR EACH ROW EXECUTE FUNCTION mlaa.tg_project_common_area();

-- ---------------------------------------------------------------- ③ 결재 요청
-- 기록의 한 버전을 승인해 달라는 요청. 그 종류의 승인 권한자 모두의 할 일에 보인다(받는 사람 목록은 저장하지 않고 조회 때 지금 권한으로 계산).
-- 넣기만 한다. 닫힘은 저장하지 않고 계산한다 — 그 버전이 승인되면(승인본 계산 뷰 v_record_approved와 같은 조건) 닫힘, 대상이 새 버전이 되면 낡음
CREATE TABLE mlaa.record_approval_request (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    project_id uuid NOT NULL,
    target_id uuid NOT NULL,
    target_ver integer NOT NULL CHECK (target_ver >= 1),
    requester_id uuid NOT NULL,
    at timestamptz NOT NULL,
    CONSTRAINT pk_record_approval_request PRIMARY KEY (id),
    CONSTRAINT uq_record_approval_request__org_key UNIQUE (org_id, id)
);
COMMENT ON TABLE mlaa.record_approval_request IS '결재 요청 — 기록 한 버전의 승인 요청(추가만). 상태는 계산: 그 버전이 승인되면 닫힘, 대상이 새 버전이 되면 낡음. 승인 도전값(사람마다 · 일회용) · 승인 기록과 다른 것';
COMMENT ON COLUMN mlaa.record_approval_request.id IS '결재 요청 ID';
COMMENT ON COLUMN mlaa.record_approval_request.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.record_approval_request.project_id IS '요청의 프로젝트 — 대상 기록의 프로젝트(넣을 때 대조)';
COMMENT ON COLUMN mlaa.record_approval_request.target_id IS '승인받을 기록';
COMMENT ON COLUMN mlaa.record_approval_request.target_ver IS '승인받을 버전';
COMMENT ON COLUMN mlaa.record_approval_request.requester_id IS '요청한 계정(서버가 인증 결과로 적음)';
COMMENT ON COLUMN mlaa.record_approval_request.at IS '요청 시각';
ALTER TABLE mlaa.record_approval_request ADD CONSTRAINT fk_record_approval_request__record_version_1 FOREIGN KEY (org_id, target_id, target_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);
ALTER TABLE mlaa.record_approval_request ADD CONSTRAINT fk_record_approval_request__project_2 FOREIGN KEY (org_id, project_id) REFERENCES mlaa.project (org_id, id);
ALTER TABLE mlaa.record_approval_request ADD CONSTRAINT fk_record_approval_request__account_3 FOREIGN KEY (org_id, requester_id) REFERENCES mlaa.account (org_id, id);
ALTER TABLE mlaa.record_approval_request ADD CONSTRAINT fk_record_approval_request__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
-- 프로젝트의 요청(할 일 목록 · 건수 — 새 것부터). 열림 · 닫힘 · 낡음은 기록 버전과 조인해 계산
CREATE INDEX ix_record_approval_request__project ON mlaa.record_approval_request (org_id, project_id, at DESC, id DESC);
CREATE FUNCTION mlaa.tg_record_approval_request_project() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE p uuid;
BEGIN
  SELECT r.project_id INTO p FROM mlaa.record r WHERE r.org_id = NEW.org_id AND r.id = NEW.target_id;
  IF p IS DISTINCT FROM NEW.project_id THEN
    RAISE EXCEPTION 'record_approval_request.project_id: 대상 기록의 프로젝트와 다릅니다' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_record_approval_request__project BEFORE INSERT ON mlaa.record_approval_request FOR EACH ROW EXECUTE FUNCTION mlaa.tg_record_approval_request_project();
GRANT SELECT, INSERT ON mlaa.record_approval_request TO mlaa_app;   -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.record_approval_request TO mlaa_maintenance;
ALTER TABLE mlaa.record_approval_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.record_approval_request FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.record_approval_request FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 요청에서 연 승인 도전값은 그 요청을 가리킨다(서버가 요청 줄에서 대상 · 버전을 읽어 지문에 함께 묶는다). 넣은 뒤 바꾸지 못한다
ALTER TABLE mlaa.approval_challenge ADD COLUMN request_id uuid;
COMMENT ON COLUMN mlaa.approval_challenge.request_id IS '이 도전값을 연 결재 요청(요청 없이 바로 승인하면 빔)';
ALTER TABLE mlaa.approval_challenge ADD CONSTRAINT fk_approval_challenge__record_approval_request_3 FOREIGN KEY (org_id, request_id) REFERENCES mlaa.record_approval_request (org_id, id);
CREATE TRIGGER tg_approval_challenge__request_fixed BEFORE UPDATE ON mlaa.approval_challenge FOR EACH ROW EXECUTE FUNCTION mlaa.tg_fixed_after_insert('request_id');

-- ---------------------------------------------------------------- ④ 상위 요구
-- 추적 링크 종류와 재확인 대상의 경유 종류에 「상위」를 더한다(두 제약을 함께 — 한쪽만 넓히면 상위의 새 버전이 낸 재확인을 넣지 못함)
ALTER TABLE mlaa.trace_link DROP CONSTRAINT trace_link_kind_check;
ALTER TABLE mlaa.trace_link ADD CONSTRAINT trace_link_kind_check CHECK (kind IN ('요구–WBS 연결', '근거', '대체', '만족', '근거 결정', '만듦', '시험함', '대응', '해결', '관련', '부름', '다룸', '포함', '확장', '출처', '기여', '드라이버 다룸', '드라이버', '소유', '보완', '본문 인용', '넘겨받은 확정본', '쓰는 조회', '보존 적용', '파기 실행', '검토 의존 범위', '방침 예외', '무결성 대상', '지키는 제약', '상위')) NOT VALID;
ALTER TABLE mlaa.trace_link VALIDATE CONSTRAINT trace_link_kind_check;
ALTER TABLE mlaa.recheck_target DROP CONSTRAINT recheck_target_via_kind_check;
ALTER TABLE mlaa.recheck_target ADD CONSTRAINT recheck_target_via_kind_check CHECK (via_kind IN ('요구–WBS 연결', '근거', '대체', '만족', '근거 결정', '만듦', '시험함', '대응', '해결', '관련', '부름', '다룸', '포함', '확장', '출처', '기여', '드라이버 다룸', '드라이버', '소유', '보완', '본문 인용', '넘겨받은 확정본', '쓰는 조회', '보존 적용', '파기 실행', '검토 의존 범위', '방침 예외', '무결성 대상', '지키는 제약', '상위')) NOT VALID;
ALTER TABLE mlaa.recheck_target VALIDATE CONSTRAINT recheck_target_via_kind_check;
-- 상위 링크의 모양: 하위(출발) → 상위(상대) 기록 하나, 양 끝의 그때 버전 고정, 줄 · 조항 · 확정본 · 출발 칸 없음, 자기 자신 금지
ALTER TABLE mlaa.trace_link ADD CONSTRAINT ck_trace_link__parent_shape CHECK (
    kind <> '상위' OR (to_id IS NOT NULL AND from_ver IS NOT NULL AND to_id <> from_id
                       AND to_pub_id IS NULL AND from_item IS NULL AND to_item IS NULL AND to_clause IS NULL AND from_field IS NULL)) NOT VALID;
ALTER TABLE mlaa.trace_link VALIDATE CONSTRAINT ck_trace_link__parent_shape;
-- 기록마다 지금 상위는 하나까지(출발 버전별이 아니라 기록별 — 버전별로 걸면 한 기록에 지금 상위가 여럿 생김). 순환 금지는 서버가 프로젝트를 잠그고 본다
CREATE UNIQUE INDEX ux_trace_link__parent ON mlaa.trace_link (org_id, from_id) WHERE kind = '상위' AND ended_at IS NULL;

-- ---------------------------------------------------------------- ⑤ 긴 글의 변경 요청 값
-- 새 값은 칸의 값을 JSON으로 적은 글이다. 20000자 글은 따옴표 · 이스케이프 때문에 4000자 상한에 들어가지 않는다 — 상한은 서버가 칸마다 본다(업무 글자 수 기준)
-- 칸 형 · 기존 값 · NULL은 그대로 둔다(형을 jsonb로 바꾸지 않음 — 옛 원문을 다시 적지 않기 위해)
ALTER TABLE mlaa.change_request_field DROP CONSTRAINT change_request_field_new_value_check;
COMMENT ON COLUMN mlaa.change_request_field.new_value IS '새 값 [DI-247] — 그 칸의 값을 JSON으로 적은 글. 글자 상한은 칸마다 서버가 본다(직렬화 길이 상한 없음)';

-- ---------------------------------------------------------------- 끝 점검
ALTER TABLE mlaa.trace_link FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.recheck_target FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.change_request_field FORCE ROW LEVEL SECURITY;
DO $do$
DECLARE bad text; n integer;
BEGIN
  -- 조직 칸이 필수인 표는 모두 행 단위 격리가 강제돼 있어야 한다(이 파일이 잠깐 푼 것을 다시 걸었는지)
  SELECT string_agg(c.relname, ', ') INTO bad
  FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
  WHERE s.nspname = 'mlaa' AND c.relkind = 'r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
    AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema = 'mlaa' AND k.table_name = c.relname AND k.column_name = 'org_id' AND k.is_nullable = 'NO');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION '행 단위 격리가 강제되지 않은 조직 표: %', bad;
  END IF;
  -- 새 칸이 다 있는가(표 둘의 칸 12 + 기존 표에 더한 칸 2)
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'mlaa'
     AND ((table_name = 'assignment' AND column_name IN ('id', 'org_id', 'target_id', 'member_id', 'ended_at'))
       OR (table_name = 'record_approval_request' AND column_name IN ('id', 'org_id', 'project_id', 'target_id', 'target_ver', 'requester_id', 'at'))
       OR (table_name = 'project' AND column_name = 'common_area_id')
       OR (table_name = 'approval_challenge' AND column_name = 'request_id'));
  IF n <> 14 THEN RAISE EXCEPTION 'V6: 새 칸 수가 다릅니다(%/14)', n; END IF;
END $do$;
