-- DB 정책 시험(작업 의존) 01 — 의존 표의 조직 경계 · 자기 의존 금지 · 지금 걸린 것 사이의 하나 · 끊은 시각 한 번 · 지우지 못함
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 의존 표는 행 단위 격리가 강제되고 정책이 하나 있다
-- @as admin
-- @expect ok
-- @want 1|1
SELECT count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity),
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'mlaa' AND p.tablename = 'wbs_dependency' AND p.policyname = 'p_org')
FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
WHERE s.nspname = 'mlaa' AND c.relname = 'wbs_dependency';
-- @end

-- @test 씨앗: 조직 둘 · 계정 · 프로젝트 · 작업 둘과 남의 작업 하나
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('22000000-0000-4000-8000-0000000000a1', '조직 a1', '고객 조직', '22000000-0000-4000-8000-0000000000b1', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('22000000-0000-4000-8000-0000000000b1', '22000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('22000000-0000-4000-8000-0000000000a2', '조직 a2', '고객 조직', '22000000-0000-4000-8000-0000000000b2', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('22000000-0000-4000-8000-0000000000b2', '22000000-0000-4000-8000-0000000000a2', '작업', 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('22000000-0000-4000-8000-0000000000e1', '22000000-0000-4000-8000-0000000000a1', 'P1', '22000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('22000000-0000-4000-8000-0000000000e2', '22000000-0000-4000-8000-0000000000a2', 'P2', '22000000-0000-4000-8000-0000000000b2', false, 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('22000000-0000-4000-8000-0000000000f1', '22000000-0000-4000-8000-0000000000a1', 'WBS 요소', '22000000-0000-4000-8000-0000000000e1', 'WBS-0001', 1);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('22000000-0000-4000-8000-0000000000f1', 1, '22000000-0000-4000-8000-0000000000a1', false, '앞 작업', '웹', now(), 1, '22000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('22000000-0000-4000-8000-0000000000f2', '22000000-0000-4000-8000-0000000000a1', 'WBS 요소', '22000000-0000-4000-8000-0000000000e1', 'WBS-0002', 1);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('22000000-0000-4000-8000-0000000000f2', 1, '22000000-0000-4000-8000-0000000000a1', false, '뒤 작업', '웹', now(), 1, '22000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('22000000-0000-4000-8000-0000000000f3', '22000000-0000-4000-8000-0000000000a2', 'WBS 요소', '22000000-0000-4000-8000-0000000000e2', 'WBS-0001', 1);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('22000000-0000-4000-8000-0000000000f3', 1, '22000000-0000-4000-8000-0000000000a2', false, '남의 작업', '웹', now(), 1, '22000000-0000-4000-8000-0000000000b2');
COMMIT;
-- @end

-- @test 의존: 앱 계정이 조직 맥락 안에서 의존을 건다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d1', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f2', '22000000-0000-4000-8000-0000000000f1', 1, '실행 선행');
COMMIT;
-- @end

-- @test 의존: 지금 걸린 것과 같은 (뒤 · 앞 · 종류)는 한 번 더 걸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d2', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f2', '22000000-0000-4000-8000-0000000000f1', 1, '실행 선행');
COMMIT;
-- @end

-- @test 의존: 자기 자신을 기다리게 걸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d3', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f1', '22000000-0000-4000-8000-0000000000f1', 1, '실행 선행');
COMMIT;
-- @end

-- @test 의존: 정해진 종류가 아니면 걸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d3', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f1', '22000000-0000-4000-8000-0000000000f2', 1, '그냥');
COMMIT;
-- @end

-- @test 의존: 없는 버전의 앞 작업에는 걸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d3', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f2', '22000000-0000-4000-8000-0000000000f1', 7, '검증 의존');
COMMIT;
-- @end

-- @test 조직 경계: 남의 조직 작업을 앞 작업으로 걸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d3', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f2', '22000000-0000-4000-8000-0000000000f3', 1, '실행 선행');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 남의 조직 줄을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a2';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d3', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f2', '22000000-0000-4000-8000-0000000000f1', 1, '검증 의존');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 의존이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a2';
SELECT count(*) FROM mlaa.wbs_dependency;
COMMIT;
-- @end

-- @test 조직 경계: 조직 맥락이 없으면 의존이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
SELECT count(*) FROM mlaa.wbs_dependency;
-- @end

-- @test 고칠 수 있는 칸: 앱 계정은 의존 종류를 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.wbs_dependency SET kind = '검증 의존' WHERE id = '22000000-0000-4000-8000-0000000000d1';
COMMIT;
-- @end

-- @test 끊기: 앱 계정이 끊은 시각을 적는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.wbs_dependency SET ended_at = now() WHERE id = '22000000-0000-4000-8000-0000000000d1';
COMMIT;
-- @end

-- @test 끊기: 끊은 시각은 다시 고치지 못한다(되살리기 없음)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.wbs_dependency SET ended_at = NULL WHERE id = '22000000-0000-4000-8000-0000000000d1';
COMMIT;
-- @end

-- @test 끊기: 끊은 뒤에는 같은 (뒤 · 앞 · 종류)를 새 줄로 다시 건다
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.wbs_dependency (id, org_id, after_id, before_id, before_ver, kind) VALUES ('22000000-0000-4000-8000-0000000000d4', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000f2', '22000000-0000-4000-8000-0000000000f1', 1, '실행 선행');
SELECT count(*) FROM mlaa.wbs_dependency;
COMMIT;
-- @end

-- @test 지우지 못함: 앱 계정은 의존을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '22000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.wbs_dependency WHERE id = '22000000-0000-4000-8000-0000000000d1';
COMMIT;
-- @end
