-- DB 정책 시험(API 오류 코드 줄) 01 — 줄 표의 조직 경계 · 넣기만 · 줄 ID · 오류 코드 겹침 · 가리키는 오류 코드의 조직
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 오류 코드 줄 표는 행 단위 격리가 강제되고 정책이 하나 있다
-- @as admin
-- @expect ok
-- @want 1|1
SELECT count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity),
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'mlaa' AND p.tablename = 'api_error_line' AND p.policyname = 'p_org')
FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
WHERE s.nspname = 'mlaa' AND c.relname = 'api_error_line';
-- @end

-- @test 씨앗: 조직 둘 · 계정 · 프로젝트 · API 하나 · 오류 코드 둘(조직 a1) · 오류 코드 하나(조직 a2)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('24000000-0000-4000-8000-0000000000a1', '조직 a1', '고객 조직', '24000000-0000-4000-8000-0000000000b1', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('24000000-0000-4000-8000-0000000000b1', '24000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('24000000-0000-4000-8000-0000000000a2', '조직 a2', '고객 조직', '24000000-0000-4000-8000-0000000000b2', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('24000000-0000-4000-8000-0000000000b2', '24000000-0000-4000-8000-0000000000a2', '작업', 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('24000000-0000-4000-8000-0000000000e1', '24000000-0000-4000-8000-0000000000a1', 'P1', '24000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('24000000-0000-4000-8000-0000000000e2', '24000000-0000-4000-8000-0000000000a2', 'P2', '24000000-0000-4000-8000-0000000000b2', false, 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('24000000-0000-4000-8000-0000000000f1', '24000000-0000-4000-8000-0000000000a1', 'API', '24000000-0000-4000-8000-0000000000e1', 'API-0001', 3);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('24000000-0000-4000-8000-0000000000f1', 1, '24000000-0000-4000-8000-0000000000a1', false, '기록 목록', '웹', now(), 1, '24000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('24000000-0000-4000-8000-0000000000c1', '24000000-0000-4000-8000-0000000000a1', '오류 코드', '24000000-0000-4000-8000-0000000000e1', 'ERR-0001', 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('24000000-0000-4000-8000-0000000000c2', '24000000-0000-4000-8000-0000000000a1', '오류 코드', '24000000-0000-4000-8000-0000000000e1', 'ERR-0002', 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('24000000-0000-4000-8000-0000000000c3', '24000000-0000-4000-8000-0000000000a2', '오류 코드', '24000000-0000-4000-8000-0000000000e2', 'ERR-0001', 1);
COMMIT;
-- @end

-- @test 줄: 앱 계정이 조직 맥락 안에서 오류 코드 줄을 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.api_error_line (rec_id, ver, no, org_id, err_id) VALUES ('24000000-0000-4000-8000-0000000000f1', 1, 1, '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000c1');
COMMIT;
-- @end

-- @test 줄: 한 버전 안에서 같은 오류 코드를 두 번 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.api_error_line (rec_id, ver, no, org_id, err_id) VALUES ('24000000-0000-4000-8000-0000000000f1', 1, 2, '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000c1');
COMMIT;
-- @end

-- @test 줄: 기록의 다음 줄 ID에서 받지 않은 줄 ID는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.api_error_line (rec_id, ver, no, org_id, err_id) VALUES ('24000000-0000-4000-8000-0000000000f1', 1, 9, '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000c2');
COMMIT;
-- @end

-- @test 줄: 다른 조직의 오류 코드는 가리키지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.api_error_line (rec_id, ver, no, org_id, err_id) VALUES ('24000000-0000-4000-8000-0000000000f1', 1, 2, '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000c3');
COMMIT;
-- @end

-- @test 줄: 없는 API 버전의 줄은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.api_error_line (rec_id, ver, no, org_id, err_id) VALUES ('24000000-0000-4000-8000-0000000000f1', 7, 2, '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000c2');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 남의 API에 줄을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a2';
INSERT INTO mlaa.api_error_line (rec_id, ver, no, org_id, err_id) VALUES ('24000000-0000-4000-8000-0000000000f1', 1, 2, '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000c2');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a2';
SELECT count(*) FROM mlaa.api_error_line;
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 줄을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.api_error_line SET err_id = '24000000-0000-4000-8000-0000000000c2' WHERE rec_id = '24000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '24000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.api_error_line WHERE rec_id = '24000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end
