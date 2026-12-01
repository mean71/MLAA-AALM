-- DB 정책 시험 05 — 프로젝트 · 역할 · 역할 할당(추가만) · 유효 할당
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 행위 기준 자료 · 역할 · 역할 버전 · 허용 행위
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.action (id, agent_ok, mcp_ok, class, name, action_group) VALUES ('P-REQ-WRITE', false, false, '일반', '요구 쓰기', '기획');INSERT INTO mlaa.action (id, agent_ok, mcp_ok, class, cond, name, action_group) VALUES ('P-PLAN-EDIT-TEST', false, false, '일반', '담당일 때만', '블록 고침', '일정');INSERT INTO mlaa.access_role (id, org_id, class, cur_ver) VALUES ('4f3fa757-2e1f-45c7-8e0f-1e22437b153d', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '일반', 1);INSERT INTO mlaa.access_role_version (role_id, ver, org_id, name, by_id, at, self_widen) VALUES ('4f3fa757-2e1f-45c7-8e0f-1e22437b153d', 1, 'a423f58e-77b8-438a-b572-6d278f7b17cc', '편집자', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', now(), '없음');INSERT INTO mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class) VALUES ('4f3fa757-2e1f-45c7-8e0f-1e22437b153d', 1, 'P-REQ-WRITE', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '프로젝트', '일반', '일반');INSERT INTO mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class) VALUES ('4f3fa757-2e1f-45c7-8e0f-1e22437b153d', 1, 'P-PLAN-EDIT-TEST', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '프로젝트', '일반', '일반');
COMMIT;
-- @end

-- @test 허용 값은 저장하지 않고 계산된다(줄 있음 + 행위 조건 → 조건부 허용)
-- @as mlaa_app
-- @expect ok
-- @want P-PLAN-EDIT-TEST=조건부 허용,P-REQ-WRITE=허용
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
SELECT string_agg(a.id || '=' || CASE WHEN a.cond IS NOT NULL THEN '조건부 허용' ELSE '허용' END, ',' ORDER BY a.id) FROM mlaa.role_allowed_action r JOIN mlaa.action a ON a.id = r.action_id WHERE r.role_id = '4f3fa757-2e1f-45c7-8e0f-1e22437b153d';
COMMIT;
-- @end

-- @test 프로젝트 만들기(유형) + 만든 계정에 역할 할당
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver, type) VALUES ('726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'MLAA', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', false, 1, '제품 회사');INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id, by_id, basis_kind, at, same_person, role_class, subject_kind) VALUES ('1fdccfc4-57dc-4054-9a47-4c22f57ff6c0', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', '4f3fa757-2e1f-45c7-8e0f-1e22437b153d', 1, '프로젝트', '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', '프로젝트 만든 사람', now(), false, '일반', '작업');INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id, by_id, basis_kind, at, same_person, role_class, subject_kind) VALUES ('c60f2614-3084-40b3-a95b-2cd67d93ef9e', 'e77f84f1-dc3f-4e3e-92bf-f966fa1667e1', '4f3fa757-2e1f-45c7-8e0f-1e22437b153d', 1, '프로젝트', '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', '명시 할당', now(), false, '일반', '작업');
COMMIT;
-- @end

-- @test 프로젝트 이름은 조직 안에서 겹치지 않는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('027e8962-e9d4-41d3-a325-f8a3ae14f9e3', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'MLAA', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', false, 1);
COMMIT;
-- @end

-- @test 역할 할당 줄은 고치지 못한다(추가만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.role_grant SET role_ver = 2 WHERE id = 'c60f2614-3084-40b3-a95b-2cd67d93ef9e';
COMMIT;
-- @end

-- @test 유효 할당 뷰: 회수 전 2
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
SELECT count(*) FROM mlaa.v_effective_grant;
COMMIT;
-- @end

-- @test 회수 줄을 더하면 유효 할당에서 빠진다(할당 줄은 그대로)
-- @as mlaa_app
-- @expect ok
-- @want 1/2
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.role_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at) VALUES ('c60f2614-3084-40b3-a95b-2cd67d93ef9e', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', '1fdccfc4-57dc-4054-9a47-4c22f57ff6c0', 1, now());SELECT (SELECT count(*) FROM mlaa.v_effective_grant) || '/' || (SELECT count(*) FROM mlaa.role_grant);
COMMIT;
-- @end

-- @test 회수는 할당마다 하나
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.role_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at) VALUES ('c60f2614-3084-40b3-a95b-2cd67d93ef9e', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', '1fdccfc4-57dc-4054-9a47-4c22f57ff6c0', 1, now());
COMMIT;
-- @end
