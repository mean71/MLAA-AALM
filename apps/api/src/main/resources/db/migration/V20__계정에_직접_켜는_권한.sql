-- 계정에 직접 켜는 권한 — 역할 할당과 따로, 계정 하나에 행위 하나를 범위(조직 · 프로젝트 하나)와 함께 켜고 끈다.
--   - 표 둘: 계정 직접 허용(넣기만) · 계정 직접 허용 끔(허용마다 하나, 넣기만). 역할 할당 · 역할 할당 회수와 같은 꼴이고 기존 표에 얹지 않는다.
--   - 행위의 「직접 켤 수 있음」: 제품 기준 자료(조직이 고치지 못함). 값은 제품 기준 자료 파일이 넣는다 — 이 파일은 칸만 더한다(기본값 아니오).
--   - 계산 한 곳: 뷰 「계정의 유효 행위」 = 역할에서 온 행위 ∪ 직접 켠 행위. 직접 허용 줄이 없으면 역할 갈래와 줄이 같다.
--     위임 · 회수 · 승인의 근거를 찾는 곳은 이 뷰가 아니라 유효 역할 할당만 읽는다(직접 허용은 근거가 되지 못한다).
--   - 프로젝트 만들기를 프로젝트 설정 · 보관과 다른 행위로 가른다(직접 켤 수 있는 것은 만들기뿐).
--   - 승인 대상 종류 값 목록에 「직접 허용」 · 「직접 허용 끔」을 더한다(같은 패스키 다시 확인의 대상).
--   - 역할 할당의 근거 종류에서 쓰이지 않는 값 「가입 — 첫 업무 계정」을 걷는다(가입 흐름의 첫 업무 계정은 소유자 계정의 명시 할당과 직접 허용으로 붙는다).
-- 한 파일 = 한 트랜잭션. 점검이 걸리면 전부 되돌려진다. V1 ~ V19는 고치지 않는다.
SET search_path = mlaa, public;

-- 기존 줄을 보려고 격리 강제를 잠깐 푼다(표 주인도 강제 아래에서는 0줄) — 끝에서 다시 건다
ALTER TABLE mlaa.role_grant NO FORCE ROW LEVEL SECURITY;
DO $do$
DECLARE def text; n bigint;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid = 'mlaa.approval_challenge'::regclass AND conname = 'approval_challenge_target_kind_check';
  IF def IS NULL OR def NOT LIKE '%역할 할당 회수%' OR def LIKE '%직접 허용%' THEN
    RAISE EXCEPTION 'approval_challenge_target_kind_check가 예상과 다릅니다: %', def;
  END IF;
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid = 'mlaa.role_grant'::regclass AND conname = 'role_grant_basis_kind_check';
  IF def IS NULL OR def NOT LIKE '%설치%' THEN
    RAISE EXCEPTION 'role_grant_basis_kind_check가 예상과 다릅니다: %', def;
  END IF;
  SELECT count(*) INTO n FROM mlaa.role_grant WHERE basis_kind = '가입 — 첫 업무 계정';
  IF n > 0 THEN
    RAISE EXCEPTION '근거 종류 「가입 — 첫 업무 계정」인 역할 할당이 % 줄 있습니다 — 사람이 확인한 뒤 다시 적용하십시오', n;
  END IF;
END $do$;

-- 할당 근거 종류 [DI-951] — 「가입 — 첫 업무 계정」을 걷는다(넣는 처리가 없던 값)
ALTER TABLE mlaa.role_grant DROP CONSTRAINT role_grant_basis_kind_check;
ALTER TABLE mlaa.role_grant ADD CONSTRAINT role_grant_basis_kind_check
  CHECK (basis_kind IN ('가입', '주인 넘기기', '명시 할당', '프로젝트 만든 사람', '설치'));

-- 행위 — 계정에 직접 켤 수 있는가
ALTER TABLE mlaa.action ADD COLUMN direct_ok boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN mlaa.action.direct_ok IS '직접 켤 수 있음 [DI-1430] — 제품 기준 자료. 승인 · 주인 · 서비스 행위와 역할 주기 권한이 있어야 작동하는 행위는 아니오';
ALTER TABLE mlaa.action ADD CONSTRAINT ck_action__direct_ok_class CHECK (NOT direct_ok OR class = '일반');
-- 행위는 제품 기준 자료다 — 앱 계정은 읽기만 한다(조직의 요청으로 「직접 켤 수 있음」이나 행위 종류가 바뀌거나, 직접 켤 수 있는
-- 새 행위 줄이 생기는 길을 막는다). 행위 줄은 변경 파일용 계정이 제품 기준 자료 파일로만 넣고 고친다
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON mlaa.action FROM mlaa_app;

-- 프로젝트 만들기를 프로젝트 설정 · 보관과 다른 행위로 가른다 — 남는 행위(P-PROJECT)는 설정 · 보관, 새 행위는 만들기(조직 범위).
-- 이름 · 풀이 · 차례 · 직접 켤 수 있음은 제품 기준 자료 파일이 채운다. 여기서는 줄만 두고, 조직 범위로 설정 · 보관을 담은 역할 버전
-- (제품 기본 역할 · 조직이 만든 역할)에 만들기를 함께 담아 지금 되던 일이 그대로 되게 한다(허용 행위 · 줄 수 있는 행위 모두).
INSERT INTO mlaa.action (id, agent_ok, mcp_ok, class, name, action_group)
VALUES ('P-PROJECT-CREATE', false, false, '일반', '프로젝트 만들기', '조직 설정')
ON CONFLICT (id) DO NOTHING;
ALTER TABLE mlaa.role_allowed_action NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grantable_action NO FORCE ROW LEVEL SECURITY;
INSERT INTO mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
SELECT role_id, ver, 'P-PROJECT-CREATE', org_id, scope, role_class, '일반'
FROM mlaa.role_allowed_action WHERE action_id = 'P-PROJECT' AND scope = '조직'
ON CONFLICT (role_id, ver, action_id) DO NOTHING;
INSERT INTO mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
SELECT role_id, ver, 'P-PROJECT-CREATE', org_id, scope
FROM mlaa.role_grantable_action WHERE action_id = 'P-PROJECT' AND scope = '조직'
ON CONFLICT (role_id, ver, action_id) DO NOTHING;
ALTER TABLE mlaa.role_allowed_action FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grantable_action FORCE ROW LEVEL SECURITY;

-- 복합 외래 키를 받치는 유일 키 — 받는 계정의 종류 · 근거 할당의 주인을 DB가 본다
ALTER TABLE mlaa.account ADD CONSTRAINT uq_account__org_kind_key UNIQUE (org_id, id, kind);
ALTER TABLE mlaa.role_grant ADD CONSTRAINT uq_role_grant__org_subject_key UNIQUE (org_id, id, subject_id);

-- LE-179 계정 직접 허용 — 조직 경계: 조직 · 생애: 추가만(끔은 끔 표에 줄을 더한다)
CREATE TABLE mlaa.account_action_grant (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    subject_kind text NOT NULL CHECK (subject_kind = '작업'),
    action_id text NOT NULL,
    scope_kind text NOT NULL CHECK (scope_kind IN ('조직', '프로젝트')),
    scope_prj_id uuid,
    by_id uuid NOT NULL,
    basis_grant_id uuid NOT NULL,
    basis_judged_ver integer NOT NULL CHECK (basis_judged_ver >= 1),
    approval_id uuid,
    at timestamptz NOT NULL,
    same_person boolean NOT NULL,
    CONSTRAINT pk_account_action_grant PRIMARY KEY (id),
    CONSTRAINT uq_account_action_grant__org_key UNIQUE (org_id, id),
    CONSTRAINT ck_account_action_grant__scope CHECK ((scope_kind = '조직' AND scope_prj_id IS NULL) OR (scope_kind = '프로젝트' AND scope_prj_id IS NOT NULL)),
    CONSTRAINT ck_account_action_grant__not_self CHECK (by_id <> subject_id)
);
COMMENT ON TABLE mlaa.account_action_grant IS '계정 직접 허용 — 계정에 행위 하나를 범위와 함께 직접 켠 줄(넣기만)';
COMMENT ON COLUMN mlaa.account_action_grant.id IS '직접 허용 ID [DI-1411]';
COMMENT ON COLUMN mlaa.account_action_grant.org_id IS '직접 허용의 조직 [DI-1412] — 받는 계정에서 복사([방침 4])';
COMMENT ON COLUMN mlaa.account_action_grant.subject_id IS '직접 허용 받는 계정 [DI-1413]';
COMMENT ON COLUMN mlaa.account_action_grant.subject_kind IS '직접 허용 받는 계정 종류 [DI-1414] — 작업 계정만';
COMMENT ON COLUMN mlaa.account_action_grant.action_id IS '직접 켠 행위 [DI-1415]';
COMMENT ON COLUMN mlaa.account_action_grant.scope_kind IS '직접 허용 범위 종류 [DI-1416]';
COMMENT ON COLUMN mlaa.account_action_grant.scope_prj_id IS '직접 허용 범위 프로젝트 [DI-1417]';
COMMENT ON COLUMN mlaa.account_action_grant.by_id IS '직접 켠 계정 [DI-1418]';
COMMENT ON COLUMN mlaa.account_action_grant.basis_grant_id IS '직접 허용 근거 할당 [DI-1419] — 켠 계정의 역할 할당';
COMMENT ON COLUMN mlaa.account_action_grant.basis_judged_ver IS '직접 허용 근거 판정 버전 [DI-1420]';
COMMENT ON COLUMN mlaa.account_action_grant.approval_id IS '직접 허용 승인 [DI-1421] — 계정 발급에 실려 온 줄은 빔';
COMMENT ON COLUMN mlaa.account_action_grant.at IS '직접 켠 시각 [DI-1422]';
COMMENT ON COLUMN mlaa.account_action_grant.same_person IS '직접 허용 같은 사람 표지 [DI-1423] — 켠 때의 사실';

-- LE-180 계정 직접 허용 끔 — 조직 경계: 조직 · 생애: 추가만(허용마다 하나)
CREATE TABLE mlaa.account_action_grant_revocation (
    grant_id uuid NOT NULL,
    org_id uuid NOT NULL,
    by_id uuid NOT NULL,
    basis_grant_id uuid NOT NULL,
    basis_judged_ver integer NOT NULL CHECK (basis_judged_ver >= 1),
    approval_id uuid,
    at timestamptz NOT NULL,
    CONSTRAINT pk_account_action_grant_revocation PRIMARY KEY (grant_id)
);
COMMENT ON TABLE mlaa.account_action_grant_revocation IS '계정 직접 허용 끔 — 직접 허용 하나를 끈 한 번(넣기만)';
COMMENT ON COLUMN mlaa.account_action_grant_revocation.grant_id IS '끈 직접 허용 [DI-1424]';
COMMENT ON COLUMN mlaa.account_action_grant_revocation.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.account_action_grant_revocation.by_id IS '직접 허용 끈 계정 [DI-1425]';
COMMENT ON COLUMN mlaa.account_action_grant_revocation.basis_grant_id IS '직접 허용 끔 근거 할당 [DI-1426] — 끈 계정의 역할 할당';
COMMENT ON COLUMN mlaa.account_action_grant_revocation.basis_judged_ver IS '직접 허용 끔 근거 판정 버전 [DI-1427]';
COMMENT ON COLUMN mlaa.account_action_grant_revocation.approval_id IS '직접 허용 끔 승인 [DI-1428]';
COMMENT ON COLUMN mlaa.account_action_grant_revocation.at IS '직접 허용 끈 시각 [DI-1429]';

-- 외래 키 — 조직 키를 넣은 복합 키라 다른 조직의 계정 · 프로젝트 · 할당 · 승인을 가리키는 줄은 DB가 거부한다
ALTER TABLE mlaa.account_action_grant ADD CONSTRAINT fk_account_action_grant__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-399 직접 허용의 조직(사본)
ALTER TABLE mlaa.account_action_grant ADD CONSTRAINT fk_account_action_grant__account_2 FOREIGN KEY (org_id, subject_id, subject_kind) REFERENCES mlaa.account (org_id, id, kind);  -- REL-400 계정이 직접 허용을 받는다(작업 계정만)
ALTER TABLE mlaa.account_action_grant ADD CONSTRAINT fk_account_action_grant__action_3 FOREIGN KEY (action_id) REFERENCES mlaa.action (id);  -- REL-401 직접 허용이 행위를 가리킨다
ALTER TABLE mlaa.account_action_grant ADD CONSTRAINT fk_account_action_grant__project_4 FOREIGN KEY (org_id, scope_prj_id) REFERENCES mlaa.project (org_id, id);  -- REL-402 프로젝트 범위 직접 허용이 그 프로젝트를 가리킨다
ALTER TABLE mlaa.account_action_grant ADD CONSTRAINT fk_account_action_grant__account_5 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-403 계정이 행위를 직접 켠다
ALTER TABLE mlaa.account_action_grant ADD CONSTRAINT fk_account_action_grant__role_grant_6 FOREIGN KEY (org_id, basis_grant_id, by_id) REFERENCES mlaa.role_grant (org_id, id, subject_id);  -- REL-404 직접 허용의 근거 할당(켠 계정의 역할 할당)
ALTER TABLE mlaa.account_action_grant ADD CONSTRAINT fk_account_action_grant__approval_7 FOREIGN KEY (org_id, approval_id) REFERENCES mlaa.approval (org_id, id);  -- REL-405 승인 기록이 직접 켜기를 승인한다
ALTER TABLE mlaa.account_action_grant_revocation ADD CONSTRAINT fk_account_action_grant_revocation__account_action_grant_1 FOREIGN KEY (org_id, grant_id) REFERENCES mlaa.account_action_grant (org_id, id);  -- REL-406 직접 허용이 끔 하나를 가진다
ALTER TABLE mlaa.account_action_grant_revocation ADD CONSTRAINT fk_account_action_grant_revocation__account_2 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-407 계정이 직접 허용을 끈다
ALTER TABLE mlaa.account_action_grant_revocation ADD CONSTRAINT fk_account_action_grant_revocation__role_grant_3 FOREIGN KEY (org_id, basis_grant_id, by_id) REFERENCES mlaa.role_grant (org_id, id, subject_id);  -- REL-408 끔의 근거 할당(끈 계정의 역할 할당)
ALTER TABLE mlaa.account_action_grant_revocation ADD CONSTRAINT fk_account_action_grant_revocation__approval_4 FOREIGN KEY (org_id, approval_id) REFERENCES mlaa.approval (org_id, id);  -- REL-409 승인 기록이 직접 끄기를 승인한다
ALTER TABLE mlaa.account_action_grant_revocation ADD CONSTRAINT fk_account_action_grant_revocation__organization_5 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 권한 · 행 단위 격리 — 앱 계정은 읽기 · 넣기만(고치기 · 지우기 없음), 유지 계정은 읽기만
GRANT SELECT, INSERT ON mlaa.account_action_grant TO mlaa_app;
GRANT SELECT ON mlaa.account_action_grant TO mlaa_maintenance;
ALTER TABLE mlaa.account_action_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.account_action_grant FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.account_action_grant FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.account_action_grant_revocation TO mlaa_app;
GRANT SELECT ON mlaa.account_action_grant_revocation TO mlaa_maintenance;
ALTER TABLE mlaa.account_action_grant_revocation ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.account_action_grant_revocation FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.account_action_grant_revocation FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

CREATE INDEX ix_account_action_grant__subject ON mlaa.account_action_grant (org_id, subject_id);  -- 받치는 조회: 권한 판정 · Q-0019-17
CREATE INDEX ix_account_action_grant__scope_prj ON mlaa.account_action_grant (org_id, scope_prj_id) WHERE scope_prj_id IS NOT NULL;  -- 프로젝트로 좁힌 감사 · 구성원
CREATE INDEX ix_account_action_grant__by ON mlaa.account_action_grant (org_id, by_id);  -- 외래 키 받침
CREATE INDEX ix_account_action_grant__basis ON mlaa.account_action_grant (org_id, basis_grant_id);  -- 외래 키 받침

-- 끄지 않은 직접 허용 — 끔 줄이 없는 것
CREATE VIEW mlaa.v_effective_action_grant WITH (security_invoker = true) AS
SELECT d.*
FROM mlaa.account_action_grant d
WHERE NOT EXISTS (SELECT 1 FROM mlaa.account_action_grant_revocation r WHERE r.grant_id = d.id);
GRANT SELECT ON mlaa.v_effective_action_grant TO mlaa_app;

-- 계정의 유효 행위 — 권한 판정의 계산 한 곳. 줄마다 어디서 왔는지(역할 / 직접)와 그 줄의 ID.
--   역할 갈래: 회수하지 않은 역할 할당 → 보관하지 않은 역할의 지금 버전 → 허용 행위
--   직접 갈래: 끄지 않은 직접 허용 ∧ 그 행위가 지금도 직접 켤 수 있음(기준 자료에서 빠지면 줄은 남고 효력만 없다)
-- 계정이 유효한지(폐기 · 연결 · 구성원 상태)와 범위 맞춤은 읽는 쪽이 건다. 부르는 쪽 권한으로 읽으므로 조직 경계 정책이 그대로 걸린다.
CREATE VIEW mlaa.v_account_action WITH (security_invoker = true) AS
SELECT g.org_id, g.subject_id, ra.action_id, g.scope_kind, g.scope_prj_id,
       '역할'::text AS source, g.id AS source_id, g.role_id, r.cur_ver AS role_ver, g.at
FROM mlaa.v_effective_grant g
JOIN mlaa.access_role r ON r.id = g.role_id AND r.archived_at IS NULL
JOIN mlaa.role_allowed_action ra ON ra.role_id = r.id AND ra.ver = r.cur_ver
UNION ALL
SELECT d.org_id, d.subject_id, d.action_id, d.scope_kind, d.scope_prj_id,
       '직접'::text AS source, d.id AS source_id, NULL::uuid AS role_id, NULL::integer AS role_ver, d.at
FROM mlaa.v_effective_action_grant d
JOIN mlaa.action act ON act.id = d.action_id AND act.direct_ok;
GRANT SELECT ON mlaa.v_account_action TO mlaa_app;

-- 승인 대상 종류 [DI-122] — 직접 켜기 · 끄기의 같은 패스키 다시 확인
ALTER TABLE mlaa.approval_challenge DROP CONSTRAINT approval_challenge_target_kind_check;
ALTER TABLE mlaa.approval_challenge ADD CONSTRAINT approval_challenge_target_kind_check
  CHECK (target_kind IN ('변경 요청', '요구', '역할 할당', '권한 역할', '조직 정책', '에이전트 연결', '기록(종류 무관)', '기준선', '가져오기 회차', '역할 할당 회수', '소유권 이전', '정본 전환', '주인 이메일 바꾸기', '인증 수단 복구', '소유자 계정 바꾸기', '확인 수단 추가·삭제', '복구 코드 다시 발급', '가져오기 회차 되돌리기', '복구 신고 기각', '현행 구조 확인', '탈퇴', '권리 요청 처리', '운영 제어', '조직 정지', '조직 정지 해제', '조직 상한', '조직 폐쇄', '조직 폐쇄 요청', '조직 폐쇄 취소', '고지 게시', '공개 승인', '종료 기준 예외', '테이블 구성',
                         '직접 허용', '직접 허용 끔'));

ALTER TABLE mlaa.role_grant FORCE ROW LEVEL SECURITY;
