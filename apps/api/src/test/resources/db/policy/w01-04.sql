-- DB 정책 시험 04 — 팀 소속 — 여러 팀 · 이력
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 구성원을 팀 둘에 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.team_membership (id, org_id, team_id, mem_id, joined_at) VALUES ('dd4fc5cf-59d0-4ed8-a2e0-4436e7e941b3', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '879b9fa0-ddfe-4d82-9d77-4ca076d051b3', '248fb05e-77dd-4f70-a317-b158030fd023', now());INSERT INTO mlaa.team_membership (id, org_id, team_id, mem_id, joined_at) VALUES ('b31a8fa7-e273-4ea0-ac3a-c152a952d975', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'debcf900-27e3-4496-968a-a654840c4503', '248fb05e-77dd-4f70-a317-b158030fd023', now());
COMMIT;
-- @end

-- @test 같은 팀에 열린 줄이 있는데 또 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.team_membership (id, org_id, team_id, mem_id, joined_at) VALUES ('c2b55b5c-458b-461f-8eda-25ba91e13b32', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '879b9fa0-ddfe-4d82-9d77-4ca076d051b3', '248fb05e-77dd-4f70-a317-b158030fd023', now());
COMMIT;
-- @end

-- @test 빼면 뺀 때를 적고 줄은 남는다 → 다시 넣으면 새 줄
-- @as mlaa_app
-- @expect ok
-- @want 3
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.team_membership SET left_at = now() WHERE team_id = '879b9fa0-ddfe-4d82-9d77-4ca076d051b3' AND mem_id = '248fb05e-77dd-4f70-a317-b158030fd023' AND left_at IS NULL;INSERT INTO mlaa.team_membership (id, org_id, team_id, mem_id, joined_at) VALUES ('0da8b04e-2076-4394-80da-2967743baa5f', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '879b9fa0-ddfe-4d82-9d77-4ca076d051b3', '248fb05e-77dd-4f70-a317-b158030fd023', now());SELECT count(*) FROM mlaa.team_membership WHERE mem_id = '248fb05e-77dd-4f70-a317-b158030fd023';
COMMIT;
-- @end

-- @test 뺀 때가 넣은 때보다 앞서면 막힌다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.team_membership (id, org_id, team_id, mem_id, joined_at, left_at) VALUES ('8ac43d1d-b4c5-484c-b44f-045e852aa736', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'debcf900-27e3-4496-968a-a654840c4503', 'aa6ba2c6-3c24-4072-99f1-109ae498f80b', now(), now() - interval '1 day');
COMMIT;
-- @end

-- @test 앱 역할은 줄을 지우지 못한다(DELETE 권한 없음)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
DELETE FROM mlaa.team_membership;
COMMIT;
-- @end
