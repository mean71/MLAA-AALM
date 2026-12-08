-- DB 정책 시험(화면 설계서 줄) 01 — 줄 표 여섯의 조직 경계 · 넣기만 · 줄 ID · 번호 겹침 · 값 검사
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 화면 설계서 줄 표 여섯은 행 단위 격리가 강제되고 정책이 하나씩 있다
-- @as admin
-- @expect ok
-- @want 6|6
SELECT count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity),
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'mlaa' AND p.tablename IN ('screen_item_line', 'screen_area_layout_line', 'screen_action_line', 'screen_validation_line', 'screen_role_diff_line', 'screen_state_text_line') AND p.policyname = 'p_org')
FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
WHERE s.nspname = 'mlaa' AND c.relname IN ('screen_item_line', 'screen_area_layout_line', 'screen_action_line', 'screen_validation_line', 'screen_role_diff_line', 'screen_state_text_line');
-- @end

-- @test 씨앗: 조직 둘 · 계정 · 프로젝트 · 화면 설계서 하나씩(다음 줄 ID 5)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('23000000-0000-4000-8000-0000000000a1', '조직 a1', '고객 조직', '23000000-0000-4000-8000-0000000000b1', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('23000000-0000-4000-8000-0000000000b1', '23000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('23000000-0000-4000-8000-0000000000a2', '조직 a2', '고객 조직', '23000000-0000-4000-8000-0000000000b2', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('23000000-0000-4000-8000-0000000000b2', '23000000-0000-4000-8000-0000000000a2', '작업', 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('23000000-0000-4000-8000-0000000000e1', '23000000-0000-4000-8000-0000000000a1', 'P1', '23000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('23000000-0000-4000-8000-0000000000e2', '23000000-0000-4000-8000-0000000000a2', 'P2', '23000000-0000-4000-8000-0000000000b2', false, 1);
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('23000000-0000-4000-8000-0000000000f1', '23000000-0000-4000-8000-0000000000a1', '화면 설계서', '23000000-0000-4000-8000-0000000000e1', 'SDS-0001', 5);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, '23000000-0000-4000-8000-0000000000a1', false, '화면 설계 하나', '웹', now(), 1, '23000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no, line_seq) VALUES ('23000000-0000-4000-8000-0000000000f2', '23000000-0000-4000-8000-0000000000a2', '화면 설계서', '23000000-0000-4000-8000-0000000000e2', 'SDS-0001', 5);
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('23000000-0000-4000-8000-0000000000f2', 1, '23000000-0000-4000-8000-0000000000a2', false, '남의 화면 설계', '웹', now(), 1, '23000000-0000-4000-8000-0000000000b2');
COMMIT;
-- @end

-- @test 항목: 앱 계정이 조직 맥락 안에서 영역 · 구성요소 줄과 배치 · 동작 · 검증 · 권한 · 상태 줄을 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';

INSERT INTO mlaa.screen_item_line (rec_id, ver, no, org_id, item_no, name, item_kind) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 1, '23000000-0000-4000-8000-0000000000a1', '1', '머리', '영역');
INSERT INTO mlaa.screen_item_line (rec_id, ver, no, org_id, item_no, name, item_kind, parent_no, ui_type, required) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 2, '23000000-0000-4000-8000-0000000000a1', '2', '제목', '표시', '1', '화면 제목', false);
INSERT INTO mlaa.screen_area_layout_line (rec_id, ver, no, org_id, area_no, place, width) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 1, '23000000-0000-4000-8000-0000000000a1', '1', '위', 12);
INSERT INTO mlaa.screen_action_line (rec_id, ver, no, org_id, action_no, item_no, process) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 1, '23000000-0000-4000-8000-0000000000a1', '1', '2', '연다');
INSERT INTO mlaa.screen_validation_line (rec_id, ver, no, org_id, validation_no, item_no, rule) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 1, '23000000-0000-4000-8000-0000000000a1', '1', '2', '비우지 않음');
INSERT INTO mlaa.screen_role_diff_line (rec_id, ver, no, org_id, role, allowed) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 1, '23000000-0000-4000-8000-0000000000a1', '보기 권한', true);
INSERT INTO mlaa.screen_state_text_line (rec_id, ver, no, org_id, state, text) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 1, '23000000-0000-4000-8000-0000000000a1', '빈 화면', '아직 없습니다');
COMMIT;
-- @end

-- @test 항목: 한 버전 안에서 항목 번호가 겹치면 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.screen_item_line (rec_id, ver, no, org_id, item_no, name, item_kind) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 3, '23000000-0000-4000-8000-0000000000a1', '1', '겹친 번호', '표시');
COMMIT;
-- @end

-- @test 항목: 정해지지 않은 항목 종류는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.screen_item_line (rec_id, ver, no, org_id, item_no, name, item_kind) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 3, '23000000-0000-4000-8000-0000000000a1', '3', '모르는 종류', '그림');
COMMIT;
-- @end

-- @test 항목: 기록의 다음 줄 ID에서 받지 않은 줄 ID는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.screen_item_line (rec_id, ver, no, org_id, item_no, name, item_kind) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 9, '23000000-0000-4000-8000-0000000000a1', '9', '받지 않은 줄 ID', '표시');
COMMIT;
-- @end

-- @test 배치: 정해지지 않은 자리는 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.screen_area_layout_line (rec_id, ver, no, org_id, area_no, place) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 2, '23000000-0000-4000-8000-0000000000a1', '2', '가운데');
COMMIT;
-- @end

-- @test 배치: 폭은 1 ~ 12만 받는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.screen_area_layout_line (rec_id, ver, no, org_id, area_no, place, width) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 2, '23000000-0000-4000-8000-0000000000a1', '2', '본문', 13);
COMMIT;
-- @end

-- @test 검증: 빈 규칙은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.screen_validation_line (rec_id, ver, no, org_id, validation_no, rule) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 2, '23000000-0000-4000-8000-0000000000a1', '2', '');
COMMIT;
-- @end

-- @test 항목: 없는 화면 설계서 버전의 줄은 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.screen_item_line (rec_id, ver, no, org_id, item_no, name, item_kind) VALUES ('23000000-0000-4000-8000-0000000000f1', 7, 3, '23000000-0000-4000-8000-0000000000a1', '3', '없는 버전', '표시');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 남의 화면 설계서에 줄을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a2';
INSERT INTO mlaa.screen_item_line (rec_id, ver, no, org_id, item_no, name, item_kind) VALUES ('23000000-0000-4000-8000-0000000000f1', 1, 3, '23000000-0000-4000-8000-0000000000a1', '3', '남의 조직 줄', '표시');
COMMIT;
-- @end

-- @test 조직 경계: 다른 조직 맥락에서는 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a2';
SELECT (SELECT count(*) FROM mlaa.screen_item_line) + (SELECT count(*) FROM mlaa.screen_area_layout_line) + (SELECT count(*) FROM mlaa.screen_action_line) + (SELECT count(*) FROM mlaa.screen_validation_line) + (SELECT count(*) FROM mlaa.screen_role_diff_line) + (SELECT count(*) FROM mlaa.screen_state_text_line);
COMMIT;
-- @end

-- @test 조직 경계: 조직 맥락이 없으면 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
SELECT count(*) FROM mlaa.screen_item_line;
-- @end

-- @test 조직 경계: 제 조직 맥락에서는 넣은 줄이 보인다
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
SELECT count(*) FROM mlaa.screen_item_line;
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 screen_item_line 줄을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.screen_item_line SET name = '고친 글' WHERE rec_id = '23000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 screen_item_line 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.screen_item_line WHERE rec_id = '23000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 screen_area_layout_line 줄을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.screen_area_layout_line SET shape = '고친 글' WHERE rec_id = '23000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 screen_area_layout_line 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.screen_area_layout_line WHERE rec_id = '23000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 screen_state_text_line 줄을 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.screen_state_text_line SET text = '고친 글' WHERE rec_id = '23000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end

-- @test 넣기만: 앱 계정은 screen_state_text_line 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '23000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.screen_state_text_line WHERE rec_id = '23000000-0000-4000-8000-0000000000f1';
COMMIT;
-- @end
