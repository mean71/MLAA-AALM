-- DB 정책 시험(결정 내용 항목) 01 — 조항 줄 표의 조직 경계 · 넣기만 · 줄 ID · 조항 번호 겹침
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 조항 줄 표는 행 단위 격리가 강제되고 정책이 하나 있다
-- @as admin
-- @expect ok
-- @want 1|1
SELECT count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity),
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'mlaa' AND p.tablename = 'decision_clause' AND p.policyname = 'p_org')
FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
WHERE s.nspname = 'mlaa' AND c.relname = 'decision_clause';
-- @end

-- @test 씨앗: 조직 둘 · 계정 · 프로젝트 · 결정 하나씩(다음 줄 ID 3)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('21000000-0000-4000-8000-0000000000a1', '조직 a1', '고객 조직', '21000000-0000-4000-8000-0000000000b1', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('21000000-0000-4000-8000-0000000000b1', '21000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('21000000-0000-4000-8000-0000000000a2', '조직 a2', '고객 조직', '21000000-0000-4000-8000-0000000000b2', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('21000000-0000-4000-8000-0000000000b2', '21000000-0000-4000-8000-0000000000a2', '작업', 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('21000000-0000-4000-8000-0000000000e1', '21000000-0000-4000-8000-0000000000a1', 'P1', '21000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('21000000-0000-4000-8000-0000000000e2', '21000000-0000-4000-8000-0000000000a2', 'P2', '21000000-0000-4000-8000-0000000000b2', false, 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('21000000-0000-4000-8000-0000000000f1', '21000000-0000-4000-8000-0000000000a1', '결정', '21000000-0000-4000-8000-0000000000e1', 'DEC-0001', 3);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('21000000-0000-4000-8000-0000000000f1', 1, '21000000-0000-4000-8000-0000000000a1', false, '결정 하나', '웹', now(), 1, '21000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('21000000-0000-4000-8000-0000000000f2', '21000000-0000-4000-8000-0000000000a2', '결정', '21000000-0000-4000-8000-0000000000e2', 'DEC-0001', 3);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('21000000-0000-4000-8000-0000000000f2', 1, '21000000-0000-4000-8000-0000000000a2', false, '남의 결정', '웹', now(), 1, '21000000-0000-4000-8000-0000000000b2');
COMMIT;
-- @end

-- @test 조항: 앱 계정이 조직 맥락 안에서 조항 줄을 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.decision_clause (rec_id, ver, no, org_id, clause_no, text) VALUES ('21000000-0000-4000-8000-0000000000f1', 1, 1, '21000000-0000-4000-8000-0000000000a1', '1', '첫 조항');
COMMIT;
-- @end

-- @test 조항: 한 버전 안에서 조항 번호가 겹치면 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.decision_clause (rec_id, ver, no, org_id, clause_no, text) VALUES ('21000000-0000-4000-8000-0000000000f1', 1, 2, '21000000-0000-4000-8000-0000000000a1', '1', '번호가 겹친 조항');
COMMIT;
-- @end

-- @test 조항: 기록의 다음 줄 ID에서 받지 않은 줄 ID는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.decision_clause (rec_id, ver, no, org_id, clause_no, text) VALUES ('21000000-0000-4000-8000-0000000000f1', 1, 9, '21000000-0000-4000-8000-0000000000a1', '9', '받지 않은 줄 ID');
COMMIT;
-- @end

-- @test 조항: 빈 본문은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.decision_clause (rec_id, ver, no, org_id, clause_no, text) VALUES ('21000000-0000-4000-8000-0000000000f1', 1, 2, '21000000-0000-4000-8000-0000000000a1', '2', '');
COMMIT;
-- @end

-- @test 조항: 없는 결정 버전의 조항은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.decision_clause (rec_id, ver, no, org_id, clause_no, text) VALUES ('21000000-0000-4000-8000-0000000000f1', 7, 2, '21000000-0000-4000-8000-0000000000a1', '2', '없는 버전');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 남의 결정에 조항을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a2';
INSERT INTO mlaa.decision_clause (rec_id, ver, no, org_id, clause_no, text) VALUES ('21000000-0000-4000-8000-0000000000f1', 1, 2, '21000000-0000-4000-8000-0000000000a1', '2', '남의 조직 줄');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 조항이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a2';
SELECT count(*) FROM mlaa.decision_clause;
COMMIT;
-- @end

-- @test 조직 경계: 조직 맥락이 없으면 조항이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
SELECT count(*) FROM mlaa.decision_clause;
-- @end

-- @test 넣기만: 앱 계정은 조항을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.decision_clause SET text = '고친 글' WHERE rec_id = '21000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 조항을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '21000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.decision_clause WHERE rec_id = '21000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end
