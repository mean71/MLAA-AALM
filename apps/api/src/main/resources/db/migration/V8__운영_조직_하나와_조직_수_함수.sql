-- 운영 조직은 하나뿐 · 서비스 범위는 운영 조직 안에서만 · 조직을 가로지르는 수(수 · 참거짓만) · DB 환경 표지
-- 한 파일 = 한 트랜잭션. 점검이 걸리면 전부 되돌려진다. V1 ~ V7은 고치지 않는다.
SET search_path = mlaa, public;

-- 기존 줄을 세려고 격리 강제를 잠깐 푼다(표 주인도 강제 아래에서는 0줄) — 끝에서 다시 건다
ALTER TABLE mlaa.organization NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grant NO FORCE ROW LEVEL SECURITY;
DO $do$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM mlaa.organization WHERE kind = '운영 조직' AND id <> '00000000-0000-7000-8000-0000000000f0';
  IF n > 0 THEN
    RAISE EXCEPTION '고정 ID가 아닌 운영 조직이 % 줄 있습니다 — 사람이 종류를 확인한 뒤 다시 적용하십시오', n;
  END IF;
  SELECT count(*) INTO n FROM mlaa.role_grant
  WHERE (subject_kind = '서비스 관리자') <> (scope_kind = '서비스')
     OR (scope_kind = '서비스' AND org_id <> '00000000-0000-7000-8000-0000000000f0');
  IF n > 0 THEN
    RAISE EXCEPTION '서비스 범위 규칙에 어긋나는 역할 할당이 % 줄 있습니다 — 사람이 확인한 뒤 다시 적용하십시오', n;
  END IF;
END $do$;

-- 운영 조직은 하나뿐이다. 고정 ID로만 만든다
CREATE UNIQUE INDEX ux_organization__operator ON mlaa.organization ((true)) WHERE kind = '운영 조직';
ALTER TABLE mlaa.organization ADD CONSTRAINT ck_organization__operator_id
  CHECK (kind <> '운영 조직' OR id = '00000000-0000-7000-8000-0000000000f0');

-- 서비스 관리자 계정 ⇔ 서비스 범위, 서비스 범위는 운영 조직 안에서만
ALTER TABLE mlaa.role_grant ADD CONSTRAINT ck_role_grant__service_scope
  CHECK ((subject_kind = '서비스 관리자') = (scope_kind = '서비스')
     AND (scope_kind <> '서비스' OR org_id = '00000000-0000-7000-8000-0000000000f0'));

ALTER TABLE mlaa.organization FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grant FORCE ROW LEVEL SECURITY;

-- 조직을 가로지르는 수 — 앱 계정은 조직 맥락 밖의 줄을 못 읽으므로 함수 둘이 수 · 참거짓만 돌려준다.
-- 함수 주인(변경 파일용 계정)도 격리 강제 아래에 있어, 함수 안에서만 거는 범위 표지(app.scope)에 묶인 읽기 정책을 둔다.
-- 앱 · 일괄 처리 계정에는 이 정책이 없다(그 계정이 같은 표지를 걸어도 0줄).
CREATE POLICY p_operator_count ON mlaa.organization FOR SELECT TO mlaa_migrator
  USING (current_setting('app.scope', true) = 'operator-count');
CREATE POLICY p_operator_count ON mlaa.account FOR SELECT TO mlaa_migrator
  USING (current_setting('app.scope', true) = 'operator-count' AND org_id = '00000000-0000-7000-8000-0000000000f0');
CREATE POLICY p_operator_count ON mlaa.account_link FOR SELECT TO mlaa_migrator
  USING (current_setting('app.scope', true) = 'operator-count' AND org_id = '00000000-0000-7000-8000-0000000000f0');
CREATE POLICY p_operator_count ON mlaa.authenticator FOR SELECT TO mlaa_migrator
  USING (current_setting('app.scope', true) = 'operator-count' AND org_id = '00000000-0000-7000-8000-0000000000f0');

-- 범위 표지는 함수 안에서만 걸고 돌아가기 전에 부른 쪽의 값으로 되돌린다(같은 트랜잭션의 로그인 전 찾기 표지를 지우지 않게)
-- 목록(p_known) 밖 고객 조직 수
CREATE FUNCTION mlaa.customer_org_count_except(p_known uuid[]) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
DECLARE prev text := coalesce(current_setting('app.scope', true), ''); n bigint;
BEGIN
  PERFORM set_config('app.scope', 'operator-count', true);
  SELECT count(*) INTO n FROM mlaa.organization
  WHERE kind = '고객 조직' AND NOT (id = ANY (coalesce(p_known, '{}'::uuid[])));
  PERFORM set_config('app.scope', prev, true);
  RETURN n;
END
$f$;
-- 운영 조직이 있나 · 서비스 관리자 계정의 쓰는 패스키 수(연결 중 · 지우지 않은 것)
CREATE FUNCTION mlaa.operator_state(OUT operator_exists boolean, OUT admin_passkeys bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
DECLARE prev text := coalesce(current_setting('app.scope', true), '');
BEGIN
  PERFORM set_config('app.scope', 'operator-count', true);
  SELECT EXISTS (SELECT 1 FROM mlaa.organization WHERE id = '00000000-0000-7000-8000-0000000000f0') INTO operator_exists;
  SELECT count(*) INTO admin_passkeys FROM mlaa.authenticator au
    JOIN mlaa.account_link l ON l.org_id = au.org_id AND l.id = au.link_id
    JOIN mlaa.account a ON a.org_id = l.org_id AND a.id = l.acc_id
  WHERE au.org_id = '00000000-0000-7000-8000-0000000000f0' AND a.kind = '서비스 관리자'
    AND l.unlinked_at IS NULL AND au.removed_at IS NULL;
  PERFORM set_config('app.scope', prev, true);
END
$f$;
REVOKE ALL ON FUNCTION mlaa.customer_org_count_except(uuid[]), mlaa.operator_state() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mlaa.customer_org_count_except(uuid[]), mlaa.operator_state() TO mlaa_app;

-- DB 환경 표지 — 이 DB가 어느 환경 것인가(환경 이름 · 계정 ID). 한 줄. 앱은 시동 때 읽어 자기 환경과 대조하고 다르면 뜨지 않는다.
-- 줄은 DB를 세울 때 한 번 넣는다(변경 파일이 넣지 않음 — 환경마다 다름):
--   배포 환경: DB 첫 준비의 마지막 단계에서 변경 파일용 계정(표 주인 mlaa_migrator)으로 — 슈퍼유저가 아닌 관리자는 스키마 권한이 없다
--     INSERT INTO mlaa.env_marker (env, account_id) VALUES ('<환경 이름>', '<계정 ID>');
--   로컬: 로컬 프로필의 변경 파일 적용 뒤 처리(db/local)가 ('local', 'local')을 넣는다
-- 복원 · 복사한 DB는 이 줄을 새 환경 값으로 바꾸기 전에는 앱이 붙지 않는다.
CREATE TABLE mlaa.env_marker (
    one boolean NOT NULL DEFAULT true CHECK (one),
    env text NOT NULL CHECK (char_length(env) BETWEEN 1 AND 20),
    account_id text NOT NULL CHECK (char_length(account_id) BETWEEN 1 AND 64),
    set_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT pk_env_marker PRIMARY KEY (one)
);
COMMENT ON TABLE mlaa.env_marker IS 'DB 환경 표지 — 한 줄(환경 이름 · 계정 ID · 정한 때)';
-- 칸 넷은 업무 자료가 아니라 배포 안전장치의 기술 칸이다 — 논리 자료 항목이 없고 기술 전용 칸 목록에 올린다(물리 방침 번호는 정해지기 전).
COMMENT ON COLUMN mlaa.env_marker.one IS '한 줄 열쇠(늘 참) — 기술 전용: 표에 줄이 하나만 있게 하는 장치. 자료 항목 없음';
COMMENT ON COLUMN mlaa.env_marker.env IS '환경 이름 — 기술 전용: 앱 시동 때 실행 환경 이름과 대조(설정 값 목록 S-16). 자료 항목 없음';
COMMENT ON COLUMN mlaa.env_marker.account_id IS '클라우드 계정 ID(로컬은 local) — 기술 전용: 앱 시동 때 설정의 계정 ID와 대조(설정 값 목록 S-16). 자료 항목 없음';
COMMENT ON COLUMN mlaa.env_marker.set_at IS '표지를 정한 때 — 기술 전용: DB를 세우거나 복원한 뒤 다시 정한 시각. 자료 항목 없음';
GRANT SELECT ON mlaa.env_marker TO mlaa_app, mlaa_maintenance;
-- env_marker: 전역 표 — 행 단위 격리 없음(조직 칸 없음)
