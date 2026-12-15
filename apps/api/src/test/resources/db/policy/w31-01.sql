-- DB 정책 시험(에이전트 접근 기록) 01 — 조직 경계 · 추가만 · 결과 값 · 대상 기록의 조직 · 에이전트가 부를 수 있는 행위 다섯
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 접근 기록 두 표는 행 단위 격리가 강제되고 정책이 하나씩 있다
-- @as admin
-- @expect ok
-- @want 2|2
SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'mlaa' AND c.relname IN ('agent_access_log', 'agent_access_target') AND c.relrowsecurity AND c.relforcerowsecurity),
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'mlaa' AND p.tablename IN ('agent_access_log', 'agent_access_target') AND p.policyname = 'p_org');
-- @end

-- @test 끝 점검: 앱 계정은 두 표에 읽기와 넣기만 있고 고치기 · 지우기 권한이 없다
-- @as admin
-- @expect ok
-- @want 2|0
SELECT count(*) FILTER (WHERE has_table_privilege('mlaa_app', t, 'SELECT') AND has_table_privilege('mlaa_app', t, 'INSERT')),
       count(*) FILTER (WHERE has_table_privilege('mlaa_app', t, 'UPDATE') OR has_table_privilege('mlaa_app', t, 'DELETE'))
FROM unnest(ARRAY['mlaa.agent_access_log', 'mlaa.agent_access_target']) AS t;
-- @end

-- @test 끝 점검: 에이전트가 부를 수 있는 행위는 일곱이다(조회 · 요구 · 결정 쓰기 · 작업 · 변경 제안 · 담당 지정 · 결정 요청 올리기 — 담당 결정 167 ②)
-- @as admin
-- @expect ok
-- @want 7|7
SELECT count(*) FILTER (WHERE agent_ok AND mcp_ok AND id IN ('P-VIEW-CONTENT', 'P-REQ', 'P-DECISION-WRITE', 'P-TASK', 'P-CHANGE-PROPOSE', 'P-ASSIGN', 'P-JUDGMENT-DRAFT')),
       count(*) FILTER (WHERE mcp_ok)
FROM mlaa.action;
-- @end

-- @test 씨앗: 조직 둘 · 계정 · 프로젝트 · 기록 셋(조직 a1 둘 · a2 하나)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('31000000-0000-4000-8000-0000000000a1', '조직 a1', '고객 조직', '31000000-0000-4000-8000-0000000000b1', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('31000000-0000-4000-8000-0000000000b1', '31000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('31000000-0000-4000-8000-0000000000a2', '조직 a2', '고객 조직', '31000000-0000-4000-8000-0000000000b2', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('31000000-0000-4000-8000-0000000000b2', '31000000-0000-4000-8000-0000000000a2', '작업', 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('31000000-0000-4000-8000-0000000000e1', '31000000-0000-4000-8000-0000000000a1', 'P1', '31000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('31000000-0000-4000-8000-0000000000e2', '31000000-0000-4000-8000-0000000000a2', 'P2', '31000000-0000-4000-8000-0000000000b2', false, 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('31000000-0000-4000-8000-0000000000f1', '31000000-0000-4000-8000-0000000000a1', 'API', '31000000-0000-4000-8000-0000000000e1', 'API-0001', 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('31000000-0000-4000-8000-0000000000f2', '31000000-0000-4000-8000-0000000000a1', 'API', '31000000-0000-4000-8000-0000000000e1', 'API-0002', 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('31000000-0000-4000-8000-000000000103', '31000000-0000-4000-8000-0000000000a2', 'API', '31000000-0000-4000-8000-0000000000e2', 'API-0001', 1);
COMMIT;
-- @end

-- @test 씨앗: 접근 기록이 가리키는 연결 하나(동의 흐름 밖 — 참조 검사를 끄고 넣는다)
-- @as admin
-- @expect ok
BEGIN;
SET LOCAL session_replication_role = replica;
INSERT INTO mlaa.agent_connection (org_id, id, client_id, acc_id, project_id, name, scope_read, scope_write, consent_apr_id, ver) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-0000000000c1', gen_random_uuid(), '31000000-0000-4000-8000-0000000000b1', '31000000-0000-4000-8000-0000000000e1', '시험 연결', true, true, gen_random_uuid(), 1);
COMMIT;
-- @end

-- @test 줄: 앱 계정이 조직 맥락 안에서 접근 기록과 돌려준 기록 줄을 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000101', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', '31000000-0000-4000-8000-0000000000f1', 1, now(), '허용');
INSERT INTO mlaa.agent_access_target (org_id, id, no, rec_id, ver) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000101', 0, '31000000-0000-4000-8000-0000000000f1', 1);
INSERT INTO mlaa.agent_access_target (org_id, id, no, rec_id, ver) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000101', 1, '31000000-0000-4000-8000-0000000000f2', 3);
COMMIT;
-- @end

-- @test 줄: 결과 값 다섯(허용 · 거부 · 실패 · 미리보기 · 유예 재발급)을 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000200', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '거부');
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000201', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '실패');
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000202', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '미리보기');
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000203', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '유예 재발급');
COMMIT;
-- @end

-- @test 줄: 모르는 결과 값은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000210', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '성공');
COMMIT;
-- @end

-- @test 줄: 빈 요청 ID는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000211', '31000000-0000-4000-8000-0000000000c1', '', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '허용');
COMMIT;
-- @end

-- @test 줄: 201자 요청 ID는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000212', '31000000-0000-4000-8000-0000000000c1', 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '허용');
COMMIT;
-- @end

-- @test 줄: 권한 ID 모양이 아니면 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000213', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'view', NULL, NULL, now(), '허용');
COMMIT;
-- @end

-- @test 줄: 없는 권한 ID는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000214', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-NONE', NULL, NULL, now(), '허용');
COMMIT;
-- @end

-- @test 줄: 대상 버전은 1 이상이다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000215', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', '31000000-0000-4000-8000-0000000000f1', 0, now(), '허용');
COMMIT;
-- @end

-- @test 줄: 다른 조직의 기록을 대상으로 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000216', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', '31000000-0000-4000-8000-000000000103', 1, now(), '허용');
COMMIT;
-- @end

-- @test 줄: 돌려준 기록 줄도 다른 조직의 기록을 가리키지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_target (org_id, id, no, rec_id, ver) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000101', 5, '31000000-0000-4000-8000-000000000103', 1);
COMMIT;
-- @end

-- @test 줄: 같은 접근 기록에 같은 순번을 두 번 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.agent_access_target (org_id, id, no, rec_id, ver) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000101', 0, '31000000-0000-4000-8000-0000000000f2', 1);
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락으로는 조직 a1의 줄을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a2';
INSERT INTO mlaa.agent_access_log (org_id, id, conn_id, rq, tool, action_id, target_id, target_ver, at, result) VALUES ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000217', '31000000-0000-4000-8000-0000000000c1', 'rq-1', 'get_record', 'P-VIEW-CONTENT', NULL, NULL, now(), '허용');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 조직 a1의 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a2';
SELECT count(*) FROM mlaa.agent_access_log;
COMMIT;
-- @end

-- @test 추가만: 앱 계정은 접근 기록을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.agent_access_log SET result = '거부' WHERE org_id = '31000000-0000-4000-8000-0000000000a1';
COMMIT;
-- @end

-- @test 추가만: 앱 계정은 접근 기록을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.agent_access_log WHERE org_id = '31000000-0000-4000-8000-0000000000a1';
COMMIT;
-- @end

-- @test 추가만: 앱 계정은 돌려준 기록 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.agent_access_target WHERE org_id = '31000000-0000-4000-8000-0000000000a1';
COMMIT;
-- @end

-- @test 끝: 조직 a1의 접근 기록은 다섯 줄 · 돌려준 기록은 두 줄이다
-- @as mlaa_app
-- @expect ok
-- @want 5|2
BEGIN;
SET LOCAL app.org_id = '31000000-0000-4000-8000-0000000000a1';
SELECT (SELECT count(*) FROM mlaa.agent_access_log), (SELECT count(*) FROM mlaa.agent_access_target);
COMMIT;
-- @end
