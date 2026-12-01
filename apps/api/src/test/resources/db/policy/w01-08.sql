-- DB 정책 시험 08 — 감사 · 운영 제어 지금 값
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 감사 로그는 넣기만 된다
-- @as mlaa_app
-- @expect ok
-- @want 1
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.audit_log (id, org_id, acc_id, action_id, target_kind, target_id, from_ver, to_ver, origin, at, decision, src_ver) VALUES ('211c9fd0-d065-41b7-a7c8-e96558dd8daf', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', 'P-REQ-WRITE', '요구', '9f712833-869e-4c74-aa84-ee07be9a0d04', 2, 3, '웹', now(), '허용', 1);SELECT 1;
COMMIT;
-- @end

-- @test 감사 로그는 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.audit_log SET reason = 'x';
COMMIT;
-- @end

-- @test 운영 제어: 사건 줄과 지금 값을 같은 트랜잭션에서 — 대조(지금 값 = 마지막 사건 값)
-- @as admin
-- @expect ok
-- @want 2
BEGIN;
INSERT INTO mlaa.outside_event (id, kind, at, ctrl, ctrl_value) VALUES ('2fce9e0d-2c0f-43a3-bbfe-dc0f5e489067', '가입 초대 발급', now(), '가입 문', '초대만');INSERT INTO mlaa.service_control_current VALUES ('가입 문', '초대만', '2fce9e0d-2c0f-43a3-bbfe-dc0f5e489067', now()) ON CONFLICT (ctrl) DO UPDATE SET ctrl_value = excluded.ctrl_value, changed_event_id = excluded.changed_event_id, changed_at = excluded.changed_at;SELECT count(*) FROM mlaa.service_control_current c JOIN LATERAL (SELECT ctrl_value FROM mlaa.outside_event e WHERE e.ctrl = c.ctrl ORDER BY e.at DESC LIMIT 1) l ON l.ctrl_value = c.ctrl_value;
COMMIT;
-- @end
