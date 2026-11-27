-- DB 정책 시험 06 — 기록 엔진 — 만들기 · 초안 버전 · 승인 · 변경 요청 · 승인본 계산
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @do 다음 단계가 쓰는 값을 읽음
-- @as admin
SELECT id FROM mlaa.account_link WHERE acc_id = '80577fbf-bd55-4b35-87c2-bfb5443a47b4';
-- @end

-- @test 기록 종류 규칙 + 번호 발급 줄
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.record_kind_rule (project_id, kind, org_id, prefix, digits, approvable, canon, action) VALUES ('726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', '요구', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'REQ', 4, true, '서비스', 'P-REQ-WRITE');INSERT INTO mlaa.record_number_counter (project_id, kind, org_id) VALUES ('726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', '요구', 'a423f58e-77b8-438a-b572-6d278f7b17cc');
COMMIT;
-- @end

-- @test 기록 만들기 — 번호 발급(줄 잠금) + 기록 + 버전 1(종류별 값 묶음)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record_number_counter SET next_no = next_no + 1 WHERE project_id = '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b' AND kind = '요구';INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('9f712833-869e-4c74-aa84-ee07be9a0d04', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '요구', '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', 'REQ-0001');INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id, field_values) VALUES ('9f712833-869e-4c74-aa84-ee07be9a0d04', 1, 'a423f58e-77b8-438a-b572-6d278f7b17cc', false, '로그인', '웹', now(), 1, '80577fbf-bd55-4b35-87c2-bfb5443a47b4', '{"분류": "기능", "우선순위": "필수"}'::jsonb);
COMMIT;
-- @end

-- @test 같은 번호의 기록은 못 만든다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('53fc4429-f553-4f36-a807-df52c825cff0', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '요구', '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', 'REQ-0001');
COMMIT;
-- @end

-- @test 제목 없는 버전은 못 만든다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('9f712833-869e-4c74-aa84-ee07be9a0d04', 9, 'a423f58e-77b8-438a-b572-6d278f7b17cc', false, NULL, '웹', now(), 1, '80577fbf-bd55-4b35-87c2-bfb5443a47b4');
COMMIT;
-- @end

-- @test 고치기 = 버전 2(옛 버전은 남음)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('9f712833-869e-4c74-aa84-ee07be9a0d04', 2, 'a423f58e-77b8-438a-b572-6d278f7b17cc', false, '패스키 로그인', '웹', now(), 1, '80577fbf-bd55-4b35-87c2-bfb5443a47b4');
COMMIT;
-- @end

-- @test 있던 버전의 제목은 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record_version SET title = '바꿈' WHERE rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04' AND ver = 1;
COMMIT;
-- @end

-- @test 승인: 도전값 → 승인 기록 → 버전에 승인 기록을 적는다(한 트랜잭션)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.approval_challenge (id, org_id, target_kind, target_id, target_ver, issued_at, requester_id, scope) VALUES ('9332228a-f250-4e8f-b333-ead10f4690d3', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '기록(종류 무관)', '9f712833-869e-4c74-aa84-ee07be9a0d04', 2, now(), '80577fbf-bd55-4b35-87c2-bfb5443a47b4', '3da3704a-d5c3-417f-80ca-fb86a910d05b');INSERT INTO mlaa.approval (id, org_id, challenge, link_id, method, screen_ver, self, action_id, basis_kind, at) VALUES ('d1ff5e38-1156-46fb-871f-b1d6dfb75c89', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '9332228a-f250-4e8f-b333-ead10f4690d3', 'f459dd2d-22d7-4300-8ea0-ebe88b0b057b', '패스키(같은 패스키 재확인)', 1, false, 'P-REQ-WRITE', '할당', now());UPDATE mlaa.approval_challenge SET used_at = now() WHERE id = '9332228a-f250-4e8f-b333-ead10f4690d3';UPDATE mlaa.record_version SET approval_id = 'd1ff5e38-1156-46fb-871f-b1d6dfb75c89', basis = '11-27 채팅 담당' WHERE rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04' AND ver = 2;
COMMIT;
-- @end

-- @test 승인 기록 칸은 다시 적지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record_version SET approval_id = NULL WHERE rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04' AND ver = 2;
COMMIT;
-- @end

-- @test 쓴 도전값은 다시 쓰지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.approval_challenge SET used_at = now() + interval '1 min' WHERE id = '9332228a-f250-4e8f-b333-ead10f4690d3';
COMMIT;
-- @end

-- @test 승인 기록은 고치지 못한다(추가만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.approval SET reason = 'x' WHERE id = 'd1ff5e38-1156-46fb-871f-b1d6dfb75c89';
COMMIT;
-- @end

-- @test 승인본 계산: 버전 2
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
SELECT approved_ver FROM mlaa.v_record_approved WHERE rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04';
COMMIT;
-- @end

-- @test 변경 요청 올리기(대상 · 바뀌는 칸) — 대상은 안 바뀐다
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.change_request (id, org_id, acc_id, origin, reason, at, project_id, apply_kind) VALUES ('ca555cae-fac5-471f-9ade-3d47ea7b1d56', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'e77f84f1-dc3f-4e3e-92bf-f966fa1667e1', '웹', '이름 바꿈', now(), '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', '승인본 변경');INSERT INTO mlaa.change_request_target (cp_id, target_id, org_id, seen_ver) VALUES ('ca555cae-fac5-471f-9ade-3d47ea7b1d56', '9f712833-869e-4c74-aa84-ee07be9a0d04', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 2);INSERT INTO mlaa.change_request_field (cp_id, target_id, field, org_id, new_value) VALUES ('ca555cae-fac5-471f-9ade-3d47ea7b1d56', '9f712833-869e-4c74-aa84-ee07be9a0d04', '제목', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '패스키로 로그인');SELECT max(ver) FROM mlaa.record_version WHERE rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04';
COMMIT;
-- @end

-- @test 변경 요청 승인 · 반영: 승인 기록 + 사용 줄 + 대상의 새 버전(버전을 만든 변경 요청) + 재확인 대상
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.approval_challenge (id, org_id, target_kind, target_id, target_ver, issued_at, requester_id, scope) VALUES ('90ba1e39-9659-43ad-bdcc-c77ef771c7c9', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '변경 요청', 'ca555cae-fac5-471f-9ade-3d47ea7b1d56', 1, now(), '80577fbf-bd55-4b35-87c2-bfb5443a47b4', 'bfa20411-c964-4d35-b134-2b288d4c8776');INSERT INTO mlaa.approval (id, org_id, challenge, link_id, method, screen_ver, self, action_id, basis_kind, at) VALUES ('3bd7e255-9046-46f0-a290-6053d69686f6', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '90ba1e39-9659-43ad-bdcc-c77ef771c7c9', 'f459dd2d-22d7-4300-8ea0-ebe88b0b057b', '패스키(같은 패스키 재확인)', 1, false, 'P-REQ-WRITE', '할당', now());INSERT INTO mlaa.approval_use (apr_id, org_id, action_id, rq, at) VALUES ('3bd7e255-9046-46f0-a290-6053d69686f6', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'P-REQ-WRITE', 'rq-1', now());UPDATE mlaa.change_request SET approval_id = '3bd7e255-9046-46f0-a290-6053d69686f6' WHERE id = 'ca555cae-fac5-471f-9ade-3d47ea7b1d56';INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, proposal_id, at, def_ver, acc_id) VALUES ('9f712833-869e-4c74-aa84-ee07be9a0d04', 3, 'a423f58e-77b8-438a-b572-6d278f7b17cc', false, '패스키로 로그인', '웹', 'ca555cae-fac5-471f-9ade-3d47ea7b1d56', now(), 1, 'e77f84f1-dc3f-4e3e-92bf-f966fa1667e1');INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('c88ff328-3771-4b8b-b329-71b78658f9a0', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '요구', '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', 'REQ-0002');INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('c88ff328-3771-4b8b-b329-71b78658f9a0', 1, 'a423f58e-77b8-438a-b572-6d278f7b17cc', false, '세션', '웹', now(), 1, '80577fbf-bd55-4b35-87c2-bfb5443a47b4');INSERT INTO mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind) VALUES ('4f4b7654-cb0c-4073-8f39-0b48bd2a5e69', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'c88ff328-3771-4b8b-b329-71b78658f9a0', '9f712833-869e-4c74-aa84-ee07be9a0d04', 2, '관련');INSERT INTO mlaa.recheck_target (id, org_id, cause_rec_id, cause_ver, target_id, target_ver, via_kind) VALUES ('aa2210a2-a67e-4d16-800c-e8265e9acf6e', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '9f712833-869e-4c74-aa84-ee07be9a0d04', 3, 'c88ff328-3771-4b8b-b329-71b78658f9a0', 1, '관련');
COMMIT;
-- @end

-- @test 승인본 계산: 변경 요청으로 생긴 버전 3(그 버전의 승인 기록 칸은 빔)
-- @as mlaa_app
-- @expect ok
-- @want 3:true
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
SELECT a.approved_ver || ':' || (SELECT approval_id IS NULL FROM mlaa.record_version WHERE rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04' AND ver = 3) FROM mlaa.v_record_approved a WHERE a.rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04';
COMMIT;
-- @end
