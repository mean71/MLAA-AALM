-- DB 정책 시험 07 — 휴지통 · 영구 삭제(묘비)
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 옮긴 때만 있고 옮긴 계정이 없으면 막힌다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET trashed_at = now() WHERE id = 'c88ff328-3771-4b8b-b329-71b78658f9a0';
COMMIT;
-- @end

-- @test 휴지통으로 옮기기 → 살아 있는 목록에서 빠진다
-- @as mlaa_app
-- @expect ok
-- @want 1
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET trashed_at = now(), trashed_by_id = '80577fbf-bd55-4b35-87c2-bfb5443a47b4' WHERE id = 'c88ff328-3771-4b8b-b329-71b78658f9a0';SELECT count(*) FROM mlaa.record WHERE project_id = '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b' AND trashed_at IS NULL;
COMMIT;
-- @end

-- @test 앱 역할은 영구 삭제 시각을 적지 못한다(유지 관리 역할만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET purged_at = now() WHERE id = 'c88ff328-3771-4b8b-b329-71b78658f9a0';
COMMIT;
-- @end

-- @test 앱 역할은 기록의 번호 · 종류를 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET no = 'REQ-9999' WHERE id = '9f712833-869e-4c74-aa84-ee07be9a0d04';
COMMIT;
-- @end

-- @test 본문 칸은 영구 삭제 전에 못 비운다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record_version SET title = NULL, field_values = '{}' WHERE rec_id = 'c88ff328-3771-4b8b-b329-71b78658f9a0';
COMMIT;
-- @end

-- @test 영구 삭제(유지 관리 역할): 시각을 적고 본문 칸을 비운다 — 기록 줄과 가리키던 추적 링크는 남는다
-- @as mlaa_maintenance
-- @expect ok
-- @want 1/1/1
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET purged_at = now() WHERE id = 'c88ff328-3771-4b8b-b329-71b78658f9a0';UPDATE mlaa.record_version SET title = NULL, description = NULL, git_link = NULL, field_values = '{}' WHERE rec_id = 'c88ff328-3771-4b8b-b329-71b78658f9a0';SELECT (SELECT count(*) FROM mlaa.record WHERE id = 'c88ff328-3771-4b8b-b329-71b78658f9a0') || '/' || (SELECT count(*) FROM mlaa.trace_link WHERE from_id = 'c88ff328-3771-4b8b-b329-71b78658f9a0') || '/' || (SELECT count(*) FROM mlaa.record_version WHERE rec_id = 'c88ff328-3771-4b8b-b329-71b78658f9a0' AND title IS NULL);
COMMIT;
-- @end

-- @test 영구 삭제 시각은 고치지 못한다
-- @as mlaa_maintenance
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET purged_at = now() + interval '1 day' WHERE id = 'c88ff328-3771-4b8b-b329-71b78658f9a0';
COMMIT;
-- @end

-- @test 유지 관리 역할도 살아 있는 기록의 본문은 못 비운다
-- @as mlaa_maintenance
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record_version SET title = NULL WHERE rec_id = '9f712833-869e-4c74-aa84-ee07be9a0d04' AND ver = 1;
COMMIT;
-- @end

-- @test 휴지통을 거치지 않고는 영구 삭제하지 못한다
-- @as mlaa_maintenance
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET purged_at = now() WHERE id = '9f712833-869e-4c74-aa84-ee07be9a0d04';
COMMIT;
-- @end

-- @test 영구 삭제 대상 찾기: 휴지통에 남은 줄이 없으면 0줄
-- @as mlaa_maintenance
-- @expect ok
-- @want 0
BEGIN;
SELECT count(*) FROM mlaa.purge_candidates(interval '0');
COMMIT;
-- @end

-- @test 씨앗: 조직 1 · 조직 2에 휴지통으로 옮긴 기록 하나씩
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, trashed_at, trashed_by_id) VALUES ('3c8022d4-eb71-4b86-ac7a-355b66de00ac', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '요구', '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b', 'REQ-0003', now() - interval '40 days', '80577fbf-bd55-4b35-87c2-bfb5443a47b4');INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('3c8022d4-eb71-4b86-ac7a-355b66de00ac', 1, 'a423f58e-77b8-438a-b572-6d278f7b17cc', false, '버릴 초안', '웹', now(), 1, '80577fbf-bd55-4b35-87c2-bfb5443a47b4');INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('822dbfa2-02aa-4cd0-8661-2f9d9d3627dc', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', '다른 프로젝트', 'cf072d23-eb97-43f1-bd77-3fce4d045f71', false, 1);INSERT INTO mlaa.record_kind_rule (project_id, kind, org_id, prefix, digits, approvable, canon, action) VALUES ('822dbfa2-02aa-4cd0-8661-2f9d9d3627dc', '요구', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', 'REQ', 4, true, '서비스', 'P-REQ-WRITE');INSERT INTO mlaa.record (id, org_id, kind, project_id, no, trashed_at, trashed_by_id) VALUES ('09f96d92-deb5-4829-9483-9247d789f865', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', '요구', '822dbfa2-02aa-4cd0-8661-2f9d9d3627dc', 'REQ-0001', now() - interval '5 days', 'cf072d23-eb97-43f1-bd77-3fce4d045f71');INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('09f96d92-deb5-4829-9483-9247d789f865', 1, 'e969aefe-0387-4759-b6fb-2007f22bcc4b', false, '남의 초안', '웹', now(), 1, 'cf072d23-eb97-43f1-bd77-3fce4d045f71');
COMMIT;
-- @end

-- @test 영구 삭제 대상 찾기: 유지 관리 역할 · 조직 맥락 없이 보존 30일 → 기간 지난 한 줄만(조직 1의 것)
-- @as mlaa_maintenance
-- @expect ok
-- @want a423f58e-77b8-438a-b572-6d278f7b17cc:3c8022d4-eb71-4b86-ac7a-355b66de00ac
BEGIN;
SELECT string_agg(org_id || ':' || record_id, ',') FROM mlaa.purge_candidates(interval '30 days');
COMMIT;
-- @end

-- @test 영구 삭제 대상 찾기: 보존 0이면 두 조직의 줄이 모두 나온다(ID만)
-- @as mlaa_maintenance
-- @expect ok
-- @want 2
BEGIN;
SELECT count(*) FROM mlaa.purge_candidates(interval '0');
COMMIT;
-- @end

-- @test 영구 삭제 대상 찾기: 살아 있는 기록 · 이미 영구 삭제한 기록은 안 나온다
-- @as mlaa_maintenance
-- @expect ok
-- @want 0
BEGIN;
SELECT count(*) FROM mlaa.purge_candidates(interval '0') WHERE record_id IN ('9f712833-869e-4c74-aa84-ee07be9a0d04', 'c88ff328-3771-4b8b-b329-71b78658f9a0');
COMMIT;
-- @end

-- @test 유지 관리 역할은 조직 1 맥락에서 조직 2의 후보를 영구 삭제하지 못한다(0줄 고쳐짐)
-- @as mlaa_maintenance
-- @expect ok
-- @want 
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET purged_at = now() WHERE id = '09f96d92-deb5-4829-9483-9247d789f865' RETURNING 1;
COMMIT;
-- @end

-- @test 후보를 받은 조직 맥락에서 영구 삭제 → 다음 찾기에서 빠진다
-- @as mlaa_maintenance
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.record SET purged_at = now() WHERE id = '3c8022d4-eb71-4b86-ac7a-355b66de00ac';UPDATE mlaa.record_version SET title = NULL, description = NULL, git_link = NULL, field_values = '{}' WHERE rec_id = '3c8022d4-eb71-4b86-ac7a-355b66de00ac';INSERT INTO mlaa.audit_log (id, org_id, acc_id, action_id, target_kind, target_id, origin, at, decision, src_ver) VALUES ('becac9a4-d69b-4299-91d1-1e5fecc31b7a', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', 'P-REQ-WRITE', '요구', '3c8022d4-eb71-4b86-ac7a-355b66de00ac', '웹', now(), '허용', 1);RESET app.org_id; SELECT count(*) FROM mlaa.purge_candidates(interval '30 days');
COMMIT;
-- @end

-- @test 찾기용 정책은 주인 역할에게도 휴지통 줄만 연다(살아 있는 기록은 0줄)
-- @as mlaa_migrator
-- @expect ok
-- @want 0
BEGIN;
SELECT count(*) FROM mlaa.record WHERE id = '9f712833-869e-4c74-aa84-ee07be9a0d04';
COMMIT;
-- @end

-- @test 영구 삭제 대상 찾기는 앱 역할이 부르지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
SELECT count(*) FROM mlaa.purge_candidates(interval '0');
COMMIT;
-- @end

-- @test 제안의 새 값은 넣을 때 비울 수 없다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.change_request_field (cp_id, target_id, field, org_id, new_value) VALUES ('ca555cae-fac5-471f-9ade-3d47ea7b1d56', '9f712833-869e-4c74-aa84-ee07be9a0d04', '설명', 'a423f58e-77b8-438a-b572-6d278f7b17cc', NULL);
COMMIT;
-- @end
