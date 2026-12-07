-- 상세 설계(상태 전이)와 권한 설계의 딸린 줄 표, 기록 종류 「권한 설계」
-- 꼴은 다른 줄 표와 같다: 기록 · 버전 · 줄 ID · 조직 + 줄의 칸. 버전은 고치지 않으므로 줄도 넣기만 한다.
-- 권한 설계는 그 프로젝트가 만드는 시스템의 권한을 설계한 기록이다 — 이 서비스의 권한(권한 역할 · 직접 허용)과 잇는 칸이 없다.

-- 기록 종류 목록에 「권한 설계」를 더한다(기록 · 종류 규칙 · 감사 대상 종류 — 같은 목록)
ALTER TABLE mlaa.record DROP CONSTRAINT record_kind_check;
ALTER TABLE mlaa.record ADD CONSTRAINT record_kind_check CHECK (kind IN ('요구', '결정', 'WBS 요소', '결정 요청', '요구사항 문서', '화면', '화면 흐름', '화면 이동', '테이블', '컬럼', '테이블 관계', '색인', '전환 계획', '전환 회차', 'API', 'API 칸', '오류 코드', '외부 연계', '전문 항목', '아키텍처 요소', '아키텍처 관계', '자산', '신뢰 경계', '위협', '대응책', '시퀀스', '상태 전이', '프로그램 설계', '품질 속성 시나리오', '제약', '정의서 절 글', '그림', '시험 계획', '시험 시나리오', '시험 케이스', '시험 회차', '결함', '헌장', '목표', '성과 지표', '이해관계자', '페르소나', '원 요구', '업무 흐름', '활동', '문제점', '개선', '유스케이스', '위험', '기술 부채', '화면 설계서', '용량 산정', '조회 정의', '조회 항목', '보존 정책 항목', '테이블 제약', '모델링 방침', '무결성 규칙', '권한 설계'));
ALTER TABLE mlaa.record_kind_rule DROP CONSTRAINT record_kind_rule_kind_check;
ALTER TABLE mlaa.record_kind_rule ADD CONSTRAINT record_kind_rule_kind_check CHECK (kind IN ('요구', '결정', 'WBS 요소', '결정 요청', '요구사항 문서', '화면', '화면 흐름', '화면 이동', '테이블', '컬럼', '테이블 관계', '색인', '전환 계획', '전환 회차', 'API', 'API 칸', '오류 코드', '외부 연계', '전문 항목', '아키텍처 요소', '아키텍처 관계', '자산', '신뢰 경계', '위협', '대응책', '시퀀스', '상태 전이', '프로그램 설계', '품질 속성 시나리오', '제약', '정의서 절 글', '그림', '시험 계획', '시험 시나리오', '시험 케이스', '시험 회차', '결함', '헌장', '목표', '성과 지표', '이해관계자', '페르소나', '원 요구', '업무 흐름', '활동', '문제점', '개선', '유스케이스', '위험', '기술 부채', '화면 설계서', '용량 산정', '조회 정의', '조회 항목', '보존 정책 항목', '테이블 제약', '모델링 방침', '무결성 규칙', '권한 설계'));
ALTER TABLE mlaa.audit_log DROP CONSTRAINT audit_log_target_kind_check;
ALTER TABLE mlaa.audit_log ADD CONSTRAINT audit_log_target_kind_check CHECK (target_kind IN ('요구', '결정', 'WBS 요소', '결정 요청', '요구사항 문서', '화면', '화면 흐름', '화면 이동', '테이블', '컬럼', '테이블 관계', '색인', '전환 계획', '전환 회차', 'API', 'API 칸', '오류 코드', '외부 연계', '전문 항목', '아키텍처 요소', '아키텍처 관계', '자산', '신뢰 경계', '위협', '대응책', '시퀀스', '상태 전이', '프로그램 설계', '품질 속성 시나리오', '제약', '정의서 절 글', '그림', '시험 계획', '시험 시나리오', '시험 케이스', '시험 회차', '결함', '헌장', '목표', '성과 지표', '이해관계자', '페르소나', '원 요구', '업무 흐름', '활동', '문제점', '개선', '유스케이스', '위험', '기술 부채', '화면 설계서', '용량 산정', '조회 정의', '조회 항목', '보존 정책 항목', '테이블 제약', '모델링 방침', '무결성 규칙', '권한 설계'));

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(수용 기준 줄 · 결정 조항과 같은 규칙, 이 변경의 줄 표 다섯이 함께 쓴다)
CREATE FUNCTION mlaa.tg_design_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer; seen boolean;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION '%.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM mlaa.%I WHERE rec_id = $1 AND ver < $2 AND no = $3)', TG_TABLE_NAME) INTO seen USING NEW.rec_id, NEW.ver, NEW.no;
  IF NOT seen THEN
    EXECUTE format('SELECT max(no) FROM mlaa.%I WHERE rec_id = $1 AND ver < $2', TG_TABLE_NAME) INTO mx USING NEW.rec_id, NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION '%.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;

-- LE-106 상태 전이 상태 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.stm_state (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    is_start boolean NOT NULL DEFAULT false,
    is_end boolean NOT NULL DEFAULT false,
    CONSTRAINT pk_stm_state PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_stm_state__name UNIQUE (rec_id, ver, name)
);
COMMENT ON TABLE mlaa.stm_state IS '상태 전이 상태 [LE-106]';
COMMENT ON COLUMN mlaa.stm_state.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.stm_state.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.stm_state.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.stm_state.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.stm_state.name IS '상태 이름 [DI-688]';
COMMENT ON COLUMN mlaa.stm_state.is_start IS '시작 상태 여부 [DI-689]';
COMMENT ON COLUMN mlaa.stm_state.is_end IS '끝 상태 여부 [DI-690]';

ALTER TABLE mlaa.stm_state ADD CONSTRAINT fk_stm_state__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.stm_state ADD CONSTRAINT fk_stm_state__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
GRANT SELECT, INSERT ON mlaa.stm_state TO mlaa_app;
GRANT SELECT ON mlaa.stm_state TO mlaa_maintenance;
ALTER TABLE mlaa.stm_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.stm_state FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.stm_state FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_stm_state__line_id BEFORE INSERT ON mlaa.stm_state FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-107 상태 전이 전이 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.stm_transition (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    trans_no text NOT NULL CHECK (char_length(trans_no) BETWEEN 1 AND 50),
    from_state text NOT NULL CHECK (char_length(from_state) BETWEEN 1 AND 200),
    event text NOT NULL CHECK (char_length(event) BETWEEN 1 AND 500),
    cond text CHECK (cond IS NULL OR char_length(cond) BETWEEN 1 AND 20000),
    to_state text NOT NULL CHECK (char_length(to_state) BETWEEN 1 AND 200),
    perm text CHECK (perm IS NULL OR char_length(perm) BETWEEN 1 AND 200),
    CONSTRAINT pk_stm_transition PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_stm_transition__trans_no UNIQUE (rec_id, ver, trans_no)
);
COMMENT ON TABLE mlaa.stm_transition IS '상태 전이 전이 [LE-107]';
COMMENT ON COLUMN mlaa.stm_transition.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.stm_transition.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.stm_transition.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.stm_transition.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.stm_transition.trans_no IS '전이 순번 [DI-691]';
COMMENT ON COLUMN mlaa.stm_transition.from_state IS '출발 상태 [DI-692]';
COMMENT ON COLUMN mlaa.stm_transition.event IS '전이 사건 [DI-693]';
COMMENT ON COLUMN mlaa.stm_transition.cond IS '전이 조건 [DI-694]';
COMMENT ON COLUMN mlaa.stm_transition.to_state IS '도착 상태 [DI-695]';
COMMENT ON COLUMN mlaa.stm_transition.perm IS '전이 권한 [DI-696]';

ALTER TABLE mlaa.stm_transition ADD CONSTRAINT fk_stm_transition__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.stm_transition ADD CONSTRAINT fk_stm_transition__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
GRANT SELECT, INSERT ON mlaa.stm_transition TO mlaa_app;
GRANT SELECT ON mlaa.stm_transition TO mlaa_maintenance;
ALTER TABLE mlaa.stm_transition ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.stm_transition FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.stm_transition FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_stm_transition__line_id BEFORE INSERT ON mlaa.stm_transition FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-183 권한 설계 역할 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.authz_design_role (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    role_id text NOT NULL CHECK (char_length(role_id) BETWEEN 1 AND 100),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    scope text CHECK (scope IS NULL OR char_length(scope) BETWEEN 1 AND 200),
    holder text CHECK (holder IS NULL OR char_length(holder) BETWEEN 1 AND 20000),
    duty text CHECK (duty IS NULL OR char_length(duty) BETWEEN 1 AND 20000),
    CONSTRAINT pk_authz_design_role PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_authz_design_role__role_id UNIQUE (rec_id, ver, role_id)
);
COMMENT ON TABLE mlaa.authz_design_role IS '권한 설계 역할 [LE-183]';
COMMENT ON COLUMN mlaa.authz_design_role.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.authz_design_role.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.authz_design_role.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.authz_design_role.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.authz_design_role.role_id IS '권한 설계 역할 ID [DI-1443]';
COMMENT ON COLUMN mlaa.authz_design_role.name IS '권한 설계 역할 이름 [DI-1444]';
COMMENT ON COLUMN mlaa.authz_design_role.scope IS '권한 설계 역할 범위 [DI-1445]';
COMMENT ON COLUMN mlaa.authz_design_role.holder IS '권한 설계 역할 대상 계정 [DI-1446]';
COMMENT ON COLUMN mlaa.authz_design_role.duty IS '권한 설계 역할 업무 [DI-1447]';

ALTER TABLE mlaa.authz_design_role ADD CONSTRAINT fk_authz_design_role__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.authz_design_role ADD CONSTRAINT fk_authz_design_role__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
GRANT SELECT, INSERT ON mlaa.authz_design_role TO mlaa_app;
GRANT SELECT ON mlaa.authz_design_role TO mlaa_maintenance;
ALTER TABLE mlaa.authz_design_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.authz_design_role FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.authz_design_role FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_authz_design_role__line_id BEFORE INSERT ON mlaa.authz_design_role FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-184 권한 설계 행위 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.authz_design_action (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    action_id text NOT NULL CHECK (char_length(action_id) BETWEEN 1 AND 100),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    human_only boolean NOT NULL DEFAULT false,
    agent text NOT NULL CHECK (agent IN ('예', '아니오')),
    agent_rule text CHECK (agent_rule IS NULL OR char_length(agent_rule) BETWEEN 1 AND 20000),
    basis text CHECK (basis IS NULL OR char_length(basis) BETWEEN 1 AND 20000),
    CONSTRAINT pk_authz_design_action PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_authz_design_action__action_id UNIQUE (rec_id, ver, action_id)
);
COMMENT ON TABLE mlaa.authz_design_action IS '권한 설계 행위 [LE-184]';
COMMENT ON COLUMN mlaa.authz_design_action.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.authz_design_action.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.authz_design_action.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.authz_design_action.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.authz_design_action.action_id IS '권한 설계 행위 ID [DI-1448]';
COMMENT ON COLUMN mlaa.authz_design_action.name IS '권한 설계 행위 이름 [DI-1449]';
COMMENT ON COLUMN mlaa.authz_design_action.human_only IS '권한 설계 행위 사람만 [DI-1450]';
COMMENT ON COLUMN mlaa.authz_design_action.agent IS '권한 설계 행위 에이전트 허용 [DI-1451]';
COMMENT ON COLUMN mlaa.authz_design_action.agent_rule IS '권한 설계 행위 에이전트 조건 글 [DI-1452]';
COMMENT ON COLUMN mlaa.authz_design_action.basis IS '권한 설계 행위 근거 [DI-1453]';

ALTER TABLE mlaa.authz_design_action ADD CONSTRAINT fk_authz_design_action__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.authz_design_action ADD CONSTRAINT fk_authz_design_action__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
GRANT SELECT, INSERT ON mlaa.authz_design_action TO mlaa_app;
GRANT SELECT ON mlaa.authz_design_action TO mlaa_maintenance;
ALTER TABLE mlaa.authz_design_action ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.authz_design_action FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.authz_design_action FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_authz_design_action__line_id BEFORE INSERT ON mlaa.authz_design_action FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-185 권한 설계 셀 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.authz_design_cell (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    action_id text NOT NULL CHECK (char_length(action_id) BETWEEN 1 AND 100),
    role_id text NOT NULL CHECK (char_length(role_id) BETWEEN 1 AND 100),
    value text NOT NULL CHECK (value IN ('예', '조건', '아니오')),
    rule text CHECK (rule IS NULL OR char_length(rule) BETWEEN 1 AND 20000),
    reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 20000),
    basis text CHECK (basis IS NULL OR char_length(basis) BETWEEN 1 AND 20000),
    CONSTRAINT pk_authz_design_cell PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_authz_design_cell__pair UNIQUE (rec_id, ver, action_id, role_id),
    CONSTRAINT ck_authz_design_cell__rule CHECK (value <> '조건' OR rule IS NOT NULL)
);
COMMENT ON TABLE mlaa.authz_design_cell IS '권한 설계 셀 [LE-185]';
COMMENT ON COLUMN mlaa.authz_design_cell.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.authz_design_cell.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.authz_design_cell.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.authz_design_cell.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.authz_design_cell.action_id IS '권한 설계 셀 행위 [DI-1455]';
COMMENT ON COLUMN mlaa.authz_design_cell.role_id IS '권한 설계 셀 역할 — 모든 역할이면 * [DI-1456]';
COMMENT ON COLUMN mlaa.authz_design_cell.value IS '권한 설계 셀 값 [DI-1457]';
COMMENT ON COLUMN mlaa.authz_design_cell.rule IS '권한 설계 셀 조건 글 [DI-1458]';
COMMENT ON COLUMN mlaa.authz_design_cell.reason IS '권한 설계 셀 이유 [DI-1459]';
COMMENT ON COLUMN mlaa.authz_design_cell.basis IS '권한 설계 셀 근거 [DI-1460]';

ALTER TABLE mlaa.authz_design_cell ADD CONSTRAINT fk_authz_design_cell__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.authz_design_cell ADD CONSTRAINT fk_authz_design_cell__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
GRANT SELECT, INSERT ON mlaa.authz_design_cell TO mlaa_app;
GRANT SELECT ON mlaa.authz_design_cell TO mlaa_maintenance;
ALTER TABLE mlaa.authz_design_cell ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.authz_design_cell FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.authz_design_cell FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_authz_design_cell__line_id BEFORE INSERT ON mlaa.authz_design_cell FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();
