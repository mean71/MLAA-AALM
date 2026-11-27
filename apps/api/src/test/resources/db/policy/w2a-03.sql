-- DB 정책 시험(기획 · 요구 + 데이터 설계) 03 — 수용 기준 줄 — 줄 ID · 표시 번호 · 검증 방법 배열
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @do 다음 단계가 쓰는 값을 읽음
-- @as admin
SELECT (regexp_match(pg_get_constraintdef(oid), $$ARRAY\['([^']+)'$$))[1] FROM pg_constraint WHERE conrelid = 'mlaa.acceptance_criterion'::regclass AND pg_get_constraintdef(oid) LIKE '%verify_methods%';
-- @end

-- @test 기록의 다음 줄 ID를 먼저 올리고 수용 기준 줄 둘을 넣는다(줄 ID 1 · 2, 표시 번호 4-1 · 4-2, 검증 방법 배열)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
UPDATE mlaa.record SET line_seq = 10 WHERE id = '7d376c06-7682-4d04-9c02-2365c61a3097';INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup, verify_methods) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 1, 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '첫 줄', '4-1', '수용 기준', 'R1', '필수', '정리됨', ARRAY['시험']);INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 1, 2, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '둘째 줄', '4-2', '수용 기준', 'R1', '필수', '정리됨');
COMMIT;
-- @end

-- @test 같은 버전에 같은 줄 ID는 못 넣는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 1, 2, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '겹침', '4-9', '수용 기준', 'R1', '필수', '정리됨');
COMMIT;
-- @end

-- @test 같은 버전에 같은 표시 번호는 못 넣는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 1, 9, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '겹침', '4-2', '수용 기준', 'R1', '필수', '정리됨');
COMMIT;
-- @end

-- @test 검증 방법은 코드 값만
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup, verify_methods) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 1, 8, 'ae233516-3b03-469e-88ec-a5c712d4d95f', 'x', '4-8', '수용 기준', 'R1', '필수', '정리됨', ARRAY['없는 값']);
COMMIT;
-- @end

-- @test 다음 줄 ID는 내리지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
UPDATE mlaa.record SET line_seq = 1 WHERE id = '7d376c06-7682-4d04-9c02-2365c61a3097';
COMMIT;
-- @end

-- @test 줄 ID는 기록의 다음 줄 ID보다 작아야 한다(먼저 올리고 넣는다)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 1, 15, 'ae233516-3b03-469e-88ec-a5c712d4d95f', 'x', '4-7', '수용 기준', 'R1', '필수', '정리됨');
COMMIT;
-- @end

-- @test 앱 역할은 수용 기준 줄을 고치지 못한다(고치면 새 버전의 줄)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
UPDATE mlaa.acceptance_criterion SET text = '바꿈' WHERE rec_id = '7d376c06-7682-4d04-9c02-2365c61a3097';
COMMIT;
-- @end

-- @test 새 버전: 줄을 나눠 표시 번호를 다시 매겨도(4-1 → 4-1-a) 줄 ID는 그대로 — 버전 2에 같은 줄 ID 1
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 2, 'ae233516-3b03-469e-88ec-a5c712d4d95f', false, '로그인', '웹', now(), 1, '27027823-389b-4df5-84c7-3e5030830129');INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 2, 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '첫 줄', '4-1-a', '수용 기준', 'R1', '필수', '정리됨');INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 2, 3, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '나눈 줄', '4-1-b', '수용 기준', 'R1', '필수', '정리됨');SELECT count(*) FROM mlaa.acceptance_criterion WHERE rec_id = '7d376c06-7682-4d04-9c02-2365c61a3097' AND no = 1;
COMMIT;
-- @end

-- @test 버전 3: 앞 버전의 줄(줄 ID 1 · 3)을 이어 쓰고, 버전 2에서 뺐던 줄(줄 ID 2)을 같은 ID로 되살리고, 새 줄은 가장 큰 ID보다 큰 ID(5)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 3, 'ae233516-3b03-469e-88ec-a5c712d4d95f', false, '로그인', '웹', now(), 1, '27027823-389b-4df5-84c7-3e5030830129');INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 3, 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '첫 줄', '4-1-a', '수용 기준', 'R1', '필수', '정리됨');INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 3, 3, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '나눈 줄', '4-1-b', '수용 기준', 'R1', '필수', '정리됨');INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 3, 2, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '둘째 줄(되살림)', '4-2', '수용 기준', 'R1', '필수', '정리됨');INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 3, 5, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '새 줄', '4-3', '수용 기준', 'R1', '필수', '정리됨');
COMMIT;
-- @end

-- @test 버전 4: 한 번도 쓰지 않은 빈 번호(4 — 가장 큰 ID 5보다 작음)는 줄 ID로 못 받는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 4, 'ae233516-3b03-469e-88ec-a5c712d4d95f', false, '로그인', '웹', now(), 1, '27027823-389b-4df5-84c7-3e5030830129');INSERT INTO mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind, release, moscow, cleanup) VALUES ('7d376c06-7682-4d04-9c02-2365c61a3097', 4, 4, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '빈 번호', '4-4', '수용 기준', 'R1', '필수', '정리됨');
COMMIT;
-- @end
