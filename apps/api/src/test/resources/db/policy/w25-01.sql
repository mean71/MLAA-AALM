-- DB 정책 시험(상세 설계 · 권한 설계 줄 표) 01 — 줄 표 다섯의 조직 경계 · 넣기만 · 줄 ID · 겹침 · 조건 셀의 조건 글 · 셀의 행위 참조 · 종류 「권한 설계」
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 줄 표 다섯은 행 단위 격리가 강제되고 정책이 하나씩 있다
-- @as admin
-- @expect ok
-- @want 5|5
SELECT count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity),
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'mlaa' AND p.tablename IN ('stm_state', 'stm_transition', 'authz_design_role', 'authz_design_action', 'authz_design_cell') AND p.policyname = 'p_org')
FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
WHERE s.nspname = 'mlaa' AND c.relname IN ('stm_state', 'stm_transition', 'authz_design_role', 'authz_design_action', 'authz_design_cell');
-- @end

-- @test 끝 점검: 종류 CHECK 셋은 앞 변경 파일의 값을 모두 지키고 「권한 설계」 하나만 더했다(목록을 다시 쓰지 않음)
-- @as admin
-- @expect ok
-- @want 3|3|3|3
SELECT count(*) FILTER (WHERE d LIKE '%''권한 설계''%'),
       count(*) FILTER (WHERE d LIKE '%''요구''%' AND d LIKE '%''무결성 규칙''%'),
       count(*) FILTER (WHERE (length(d) - length(replace(d, '::text', ''))) / 6 = 59),
       count(*)
FROM (SELECT pg_get_constraintdef(k.oid) AS d FROM pg_constraint k
      WHERE k.conname IN ('record_kind_check', 'record_kind_rule_kind_check', 'audit_log_target_kind_check')) s;
-- @end

-- @test 씨앗: 조직 둘 · 계정 · 프로젝트 · 권한 설계 하나씩(다음 줄 ID 4)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('25000000-0000-4000-8000-0000000000a1', '조직 a1', '고객 조직', '25000000-0000-4000-8000-0000000000b1', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('25000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('25000000-0000-4000-8000-0000000000a2', '조직 a2', '고객 조직', '25000000-0000-4000-8000-0000000000b2', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('25000000-0000-4000-8000-0000000000b2', '25000000-0000-4000-8000-0000000000a2', '작업', 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('25000000-0000-4000-8000-0000000000e1', '25000000-0000-4000-8000-0000000000a1', 'P1', '25000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('25000000-0000-4000-8000-0000000000e2', '25000000-0000-4000-8000-0000000000a2', 'P2', '25000000-0000-4000-8000-0000000000b2', false, 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('25000000-0000-4000-8000-0000000000f1', '25000000-0000-4000-8000-0000000000a1', '권한 설계', '25000000-0000-4000-8000-0000000000e1', 'AZD-0001', 4);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, '25000000-0000-4000-8000-0000000000a1', false, '권한 설계 하나', '웹', now(), 1, '25000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('25000000-0000-4000-8000-0000000000f2', '25000000-0000-4000-8000-0000000000a2', '권한 설계', '25000000-0000-4000-8000-0000000000e2', 'AZD-0001', 4);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('25000000-0000-4000-8000-0000000000f2', 1, '25000000-0000-4000-8000-0000000000a2', false, '남의 권한 설계', '웹', now(), 1, '25000000-0000-4000-8000-0000000000b2');
COMMIT;
-- @end

-- @test 줄: 앱 계정이 조직 맥락 안에서 역할 · 행위 · 셀 줄을 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.authz_design_role (rec_id, ver, no, org_id, role_id, name) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 1, '25000000-0000-4000-8000-0000000000a1', 'R-A', '관리자');
INSERT INTO mlaa.authz_design_action (rec_id, ver, no, org_id, action_id, name, human_only, agent) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 2, '25000000-0000-4000-8000-0000000000a1', 'P-A', '보기', false, '예');
INSERT INTO mlaa.authz_design_cell (rec_id, ver, no, org_id, action_id, role_id, value, rule) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 3, '25000000-0000-4000-8000-0000000000a1', 'P-A', '*', '조건', '자기 것만');
COMMIT;
-- @end

-- @test 셀: 같은 짝의 셀은 둘 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.authz_design_cell (rec_id, ver, no, org_id, action_id, role_id, value, rule) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 4, '25000000-0000-4000-8000-0000000000a1', 'P-A', '*', '예', NULL);
COMMIT;
-- @end

-- @test 셀: 조건 셀은 조건 글이 없으면 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.authz_design_cell (rec_id, ver, no, org_id, action_id, role_id, value, rule) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 4, '25000000-0000-4000-8000-0000000000a1', 'P-A', 'R-A', '조건', NULL);
COMMIT;
-- @end

-- @test 셀: 값은 예 · 조건 · 아니오 가운데 하나다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.authz_design_cell (rec_id, ver, no, org_id, action_id, role_id, value, rule) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 4, '25000000-0000-4000-8000-0000000000a1', 'P-A', 'R-A', '허용', NULL);
COMMIT;
-- @end

-- @test 셀: 그 버전에 없는 행위를 가리키는 셀은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.authz_design_cell (rec_id, ver, no, org_id, action_id, role_id, value, rule) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 4, '25000000-0000-4000-8000-0000000000a1', 'P-X', 'R-A', '예', NULL);
COMMIT;
-- @end

-- @test 줄: 기록의 다음 줄 ID에서 받지 않은 줄 ID는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.authz_design_role (rec_id, ver, no, org_id, role_id, name) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 9, '25000000-0000-4000-8000-0000000000a1', 'R-B', '받지 않은 줄 ID');
COMMIT;
-- @end

-- @test 행위: 같은 버전 안에서 행위 ID는 겹치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.authz_design_action (rec_id, ver, no, org_id, action_id, name, human_only, agent) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 3, '25000000-0000-4000-8000-0000000000a1', 'P-A', '겹친 행위', false, '예');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 남의 기록에 줄을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a2';
INSERT INTO mlaa.stm_state (rec_id, ver, no, org_id, name) VALUES ('25000000-0000-4000-8000-0000000000f1', 1, 0, '25000000-0000-4000-8000-0000000000a1', '남의 조직 줄');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a2';
SELECT (SELECT count(*) FROM mlaa.authz_design_cell) + (SELECT count(*) FROM mlaa.authz_design_role);
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 셀을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.authz_design_cell SET value = '아니오' WHERE rec_id = '25000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 역할 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '25000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.authz_design_role WHERE rec_id = '25000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 종류: 기록 종류 목록에 없는 종류는 넣지 못한다(「권한 설계」는 받음 — 씨앗이 넣음)
-- @as admin
-- @expect fail
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('25000000-0000-4000-8000-0000000000f9', '25000000-0000-4000-8000-0000000000a1', '권한 설계서', '25000000-0000-4000-8000-0000000000e1', 'AZX-0001', 1);
-- @end
