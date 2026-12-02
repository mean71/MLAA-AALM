-- DB 정책 시험(계정에 직접 켜는 권한) 01 — 직접 허용 · 끔(추가만) · 조직 경계 · 계정의 유효 행위(역할 ∪ 직접)
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 씨앗: 조직 둘 · 소유자 계정과 주인 역할 할당 · 업무 계정 · 프로젝트
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('d0000000-0000-7000-8000-0000000000a0', '직접 허용 시험 조직 가', '고객 조직', 'd0000000-0000-7000-8000-0000000000a1', 'Asia/Seoul', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('d0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000a0', '소유자', 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('d0000000-0000-7000-8000-0000000000a2', 'd0000000-0000-7000-8000-0000000000a0', '작업', 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('d0000000-0000-7000-8000-0000000000a3', 'd0000000-0000-7000-8000-0000000000a0', '작업', 1);
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind) VALUES ('d0000000-0000-7000-8000-0000000000c1', 'd0000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-0000000000a1', 1, '조직', 'd0000000-0000-7000-8000-0000000000a0', '가입', now(), false, '주인', '소유자');
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('d0000000-0000-7000-8000-0000000000d1', 'd0000000-0000-7000-8000-0000000000a0', '직접 허용 시험 프로젝트 가', 'd0000000-0000-7000-8000-0000000000a1', false, 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('d0000000-0000-7000-8000-0000000000b0', '직접 허용 시험 조직 나', '고객 조직', 'd0000000-0000-7000-8000-0000000000b1', 'Asia/Seoul', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('d0000000-0000-7000-8000-0000000000b1', 'd0000000-0000-7000-8000-0000000000b0', '소유자', 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('d0000000-0000-7000-8000-0000000000b2', 'd0000000-0000-7000-8000-0000000000b0', '작업', 1);
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind) VALUES ('d0000000-0000-7000-8000-0000000000c2', 'd0000000-0000-7000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000a1', 1, '조직', 'd0000000-0000-7000-8000-0000000000b0', '가입', now(), false, '주인', '소유자');
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('d0000000-0000-7000-8000-0000000000d2', 'd0000000-0000-7000-8000-0000000000b0', '직접 허용 시험 프로젝트 나', 'd0000000-0000-7000-8000-0000000000b1', false, 1);
COMMIT;
-- @end

-- @test 직접 허용 줄이 없으면 계정의 유효 행위는 역할에서 온 줄과 같다
-- @as mlaa_app
-- @expect ok
-- @want t
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
SELECT ((SELECT count(*) FROM mlaa.v_account_action) = (SELECT count(*) FROM mlaa.v_effective_grant g JOIN mlaa.access_role r ON r.id = g.role_id AND r.archived_at IS NULL JOIN mlaa.role_allowed_action ra ON ra.role_id = r.id AND ra.ver = r.cur_ver)) AND (SELECT count(*) FROM mlaa.v_account_action) > 0 AND (SELECT count(*) FROM mlaa.v_account_action WHERE source = '직접') = 0;
COMMIT;
-- @end

-- @test 직접 켤 수 있는 행위는 프로젝트 만들기 하나다(제품 기준 자료)
-- @as admin
-- @expect ok
-- @want P-PROJECT-CREATE
BEGIN;
SELECT string_agg(id, ',' ORDER BY id) FROM mlaa.action WHERE direct_ok;
COMMIT;
-- @end

-- @test 업무 계정에 프로젝트 만들기를 조직 범위로 직접 켠다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000e1', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a2', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 직접 켠 행위가 계정의 유효 행위에 출처 「직접」으로 든다
-- @as mlaa_app
-- @expect ok
-- @want 직접|조직|true
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
SELECT source || '|' || scope_kind || '|' || (role_id IS NULL) FROM mlaa.v_account_action WHERE subject_id = 'd0000000-0000-7000-8000-0000000000a2' AND action_id = 'P-PROJECT-CREATE';
COMMIT;
-- @end

-- @test 역할에서 온 줄 수는 그대로다(직접 줄만 하나 늘었다)
-- @as mlaa_app
-- @expect ok
-- @want t
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
SELECT (SELECT count(*) FROM mlaa.v_account_action WHERE source = '역할') = (SELECT count(*) FROM mlaa.v_effective_grant g JOIN mlaa.access_role r ON r.id = g.role_id AND r.archived_at IS NULL JOIN mlaa.role_allowed_action ra ON ra.role_id = r.id AND ra.ver = r.cur_ver) AND (SELECT count(*) FROM mlaa.v_account_action WHERE source = '직접') = 1;
COMMIT;
-- @end

-- @test 다른 조직 맥락에서는 직접 허용 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000b0';
SELECT (SELECT count(*) FROM mlaa.account_action_grant) + (SELECT count(*) FROM mlaa.v_account_action WHERE source = '직접');
COMMIT;
-- @end

-- @test 조직 맥락이 없으면 직접 허용 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SELECT count(*) FROM mlaa.account_action_grant;
COMMIT;
-- @end

-- @test 조직 맥락과 다른 조직의 줄은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000b0', 'd0000000-0000-7000-8000-0000000000b2', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000b1', 'd0000000-0000-7000-8000-0000000000c2', 1, now(), false);
COMMIT;
-- @end

-- @test 다른 조직의 계정에는 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000b2', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 다른 조직의 프로젝트 범위로는 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '프로젝트', 'd0000000-0000-7000-8000-0000000000d2', 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 다른 조직의 역할 할당을 근거로 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c2', 1, now(), false);
COMMIT;
-- @end

-- @test 켠 계정의 것이 아닌 역할 할당은 근거가 되지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a2', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 소유자 계정에는 켜지 못한다(받는 계정은 작업 계정만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a1', '소유자', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a2', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 소유자 계정을 작업 계정이라고 적어도 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a1', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a2', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 자기 계정에는 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a1', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 프로젝트 범위인데 프로젝트가 없으면 거부
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '프로젝트', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 조직 범위인데 프로젝트를 적으면 거부
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '조직', 'd0000000-0000-7000-8000-0000000000d1', 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 서비스 범위로는 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '서비스', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 없는 행위는 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-NO-SUCH', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 프로젝트 범위로 직접 켠다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000e2', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '프로젝트', 'd0000000-0000-7000-8000-0000000000d1', 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 직접 허용 줄은 고치지 못한다(추가만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
UPDATE mlaa.account_action_grant SET at = now() WHERE id = 'd0000000-0000-7000-8000-0000000000e2';
COMMIT;
-- @end

-- @test 직접 허용 줄은 지우지 못한다(추가만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
DELETE FROM mlaa.account_action_grant WHERE id = 'd0000000-0000-7000-8000-0000000000e2';
COMMIT;
-- @end

-- @test 유지 계정은 직접 허용을 넣지 못한다(읽기만)
-- @as mlaa_maintenance
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a3', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 다른 조직의 직접 허용은 끄지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000b0';
INSERT INTO mlaa.account_action_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at) VALUES ('d0000000-0000-7000-8000-0000000000e1', 'd0000000-0000-7000-8000-0000000000b0', 'd0000000-0000-7000-8000-0000000000b1', 'd0000000-0000-7000-8000-0000000000c2', 1, now());
COMMIT;
-- @end

-- @test 끈 계정의 것이 아닌 역할 할당은 끔의 근거가 되지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at) VALUES ('d0000000-0000-7000-8000-0000000000e1', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a2', 'd0000000-0000-7000-8000-0000000000c1', 1, now());
COMMIT;
-- @end

-- @test 직접 허용을 끈다(끔 줄 하나)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at) VALUES ('d0000000-0000-7000-8000-0000000000e1', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now());
COMMIT;
-- @end

-- @test 끈 직접 허용은 유효 행위에서 빠지고 줄은 그대로 남는다
-- @as mlaa_app
-- @expect ok
-- @want 0/0/1
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
SELECT (SELECT count(*) FROM mlaa.v_account_action WHERE source_id = 'd0000000-0000-7000-8000-0000000000e1') || '/' || (SELECT count(*) FROM mlaa.v_effective_action_grant WHERE id = 'd0000000-0000-7000-8000-0000000000e1') || '/' || (SELECT count(*) FROM mlaa.account_action_grant WHERE id = 'd0000000-0000-7000-8000-0000000000e1');
COMMIT;
-- @end

-- @test 끔은 직접 허용마다 하나다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at) VALUES ('d0000000-0000-7000-8000-0000000000e1', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now());
COMMIT;
-- @end

-- @test 끔 줄은 고치지 못한다(추가만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
UPDATE mlaa.account_action_grant_revocation SET at = now() WHERE grant_id = 'd0000000-0000-7000-8000-0000000000e1';
COMMIT;
-- @end

-- @test 끔 줄은 지우지 못한다(추가만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
DELETE FROM mlaa.account_action_grant_revocation WHERE grant_id = 'd0000000-0000-7000-8000-0000000000e1';
COMMIT;
-- @end

-- @test 끈 뒤 같은 계정 · 행위 · 범위로 다시 켤 수 있다(새 줄)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind, scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person) VALUES ('d0000000-0000-7000-8000-0000000000e3', 'd0000000-0000-7000-8000-0000000000a0', 'd0000000-0000-7000-8000-0000000000a2', '작업', 'P-PROJECT-CREATE', '조직', NULL, 'd0000000-0000-7000-8000-0000000000a1', 'd0000000-0000-7000-8000-0000000000c1', 1, now(), false);
COMMIT;
-- @end

-- @test 행위가 「직접 켤 수 있음」에서 빠지면 줄은 남고 유효 행위에서만 빠진다
-- @as admin
-- @expect ok
-- @want 0/2
BEGIN;
UPDATE mlaa.action SET direct_ok = false WHERE id = 'P-PROJECT-CREATE';
SELECT (SELECT count(*) FROM mlaa.v_account_action WHERE source = '직접') || '/' || (SELECT count(*) FROM mlaa.v_effective_action_grant);
COMMIT;
-- @end

-- @test 되돌리면 다시 유효 행위에 든다
-- @as admin
-- @expect ok
-- @want 2
BEGIN;
UPDATE mlaa.action SET direct_ok = true WHERE id = 'P-PROJECT-CREATE';
SELECT count(*) FROM mlaa.v_account_action WHERE source = '직접';
COMMIT;
-- @end

-- @test 승인 행위는 직접 켤 수 있음으로 바꾸지 못한다
-- @as admin
-- @expect fail
BEGIN;
UPDATE mlaa.action SET direct_ok = true WHERE id = 'P-BASELINE-CHANGE';
COMMIT;
-- @end

-- @test 주인 행위는 직접 켤 수 있음으로 바꾸지 못한다
-- @as admin
-- @expect fail
BEGIN;
UPDATE mlaa.action SET direct_ok = true WHERE class = '주인';
COMMIT;
-- @end

-- @test 서비스 행위는 직접 켤 수 있음으로 바꾸지 못한다
-- @as admin
-- @expect fail
BEGIN;
UPDATE mlaa.action SET direct_ok = true WHERE class = '서비스';
COMMIT;
-- @end

-- @test 앱 계정은 행위의 직접 켤 수 있음을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
UPDATE mlaa.action SET direct_ok = true WHERE id = 'P-REQ-WRITE';
COMMIT;
-- @end

-- @test 앱 계정은 행위 줄을 넣지 못한다(직접 켤 수 있는 새 행위를 만들 길이 없다)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
INSERT INTO mlaa.action (id, agent_ok, mcp_ok, class, name, direct_ok) VALUES ('P-APP-MADE', false, false, '일반', '앱이 만든 행위', true);
COMMIT;
-- @end

-- @test 앱 계정은 행위 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'd0000000-0000-7000-8000-0000000000a0';
DELETE FROM mlaa.action WHERE id = 'P-REQ-WRITE';
COMMIT;
-- @end

-- @test 역할 할당의 근거 종류 「가입 — 첫 업무 계정」은 걷혔다
-- @as admin
-- @expect fail
BEGIN;
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind) VALUES ('d0000000-0000-7000-8000-0000000000ef', 'd0000000-0000-7000-8000-0000000000a3', '00000000-0000-7000-8000-0000000000a2', 1, '조직', 'd0000000-0000-7000-8000-0000000000a0', '가입 — 첫 업무 계정', now(), false, '일반', '작업');
COMMIT;
-- @end

-- @test 프로젝트 만들기와 설정 · 보관은 다른 행위다 — 조직 범위로 설정 · 보관을 담은 제품 기본 역할은 만들기도 담는다
-- @as admin
-- @expect ok
-- @want t
BEGIN;
SELECT (SELECT string_agg(role_id::text, ',' ORDER BY role_id) FROM mlaa.role_allowed_action WHERE action_id = 'P-PROJECT' AND scope = '조직' AND org_id IS NULL) = (SELECT string_agg(role_id::text, ',' ORDER BY role_id) FROM mlaa.role_allowed_action WHERE action_id = 'P-PROJECT-CREATE' AND org_id IS NULL) AND (SELECT count(*) FROM mlaa.role_allowed_action WHERE action_id = 'P-PROJECT-CREATE' AND scope <> '조직') = 0 AND (SELECT NOT direct_ok FROM mlaa.action WHERE id = 'P-PROJECT');
COMMIT;
-- @end

-- @test 승인 도전값의 대상 종류에 직접 허용 · 직접 허용 끔이 있다
-- @as admin
-- @expect ok
-- @want t
BEGIN;
SELECT (pg_get_constraintdef(oid) LIKE '%''직접 허용''%') AND (pg_get_constraintdef(oid) LIKE '%''직접 허용 끔''%') FROM pg_constraint WHERE conrelid = 'mlaa.approval_challenge'::regclass AND conname = 'approval_challenge_target_kind_check';
COMMIT;
-- @end
