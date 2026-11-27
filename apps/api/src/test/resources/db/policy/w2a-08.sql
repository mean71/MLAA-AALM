-- DB 정책 시험(기획 · 요구 + 데이터 설계) 08 — 영구 삭제(묘비) — 종류 표의 줄
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 살아 있는 기록의 종류 표 줄은 유지 관리 역할도 못 지운다
-- @as mlaa_maintenance
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
DELETE FROM mlaa.data_column_version WHERE rec_id = 'd7414547-f12c-47c3-8784-ad0dcc2572af';
COMMIT;
-- @end

-- @test 앱 역할은 종류 표의 줄을 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
DELETE FROM mlaa.data_column_version WHERE rec_id = 'd7414547-f12c-47c3-8784-ad0dcc2572af';
COMMIT;
-- @end

-- @test 영구 삭제된 기록의 종류 표 줄만 유지 관리 역할이 지운다(기록 줄 · 버전 줄은 남음)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('57341648-b6fa-406d-bebc-c8f90f504cad', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '요구', '008a422f-b415-401c-87f3-bce8ad7c601a', 'T-0099');INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('57341648-b6fa-406d-bebc-c8f90f504cad', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', false, '버릴 테이블', '웹', now(), 1, '27027823-389b-4df5-84c7-3e5030830129');INSERT INTO mlaa.data_table_version (rec_id, ver, org_id, lname, type, view) VALUES ('57341648-b6fa-406d-bebc-c8f90f504cad', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '버림', '기본', '둘 다');
COMMIT;
-- @end

-- @test 이어서: 휴지통 → 영구 삭제 시각 → 종류 표 줄 지움
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
UPDATE mlaa.record SET trashed_at = now(), trashed_by_id = '27027823-389b-4df5-84c7-3e5030830129' WHERE id = '57341648-b6fa-406d-bebc-c8f90f504cad';
COMMIT;
-- @end

-- @test 이어서: 유지 관리 역할
-- @as mlaa_maintenance
-- @expect ok
-- @want 1/1/0
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
UPDATE mlaa.record SET purged_at = now() WHERE id = '57341648-b6fa-406d-bebc-c8f90f504cad'; DELETE FROM mlaa.data_table_version WHERE rec_id = '57341648-b6fa-406d-bebc-c8f90f504cad';SELECT (SELECT count(*) FROM mlaa.record WHERE id = '57341648-b6fa-406d-bebc-c8f90f504cad') || '/' || (SELECT count(*) FROM mlaa.record_version WHERE rec_id = '57341648-b6fa-406d-bebc-c8f90f504cad') || '/' || (SELECT count(*) FROM mlaa.data_table_version WHERE rec_id = '57341648-b6fa-406d-bebc-c8f90f504cad');
COMMIT;
-- @end

-- @test 영구 삭제의 차례 씨앗: 관계(머리 표)와 관계 컬럼 짝(줄 표)이 있는 영구 삭제된 기록
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('dd21b4b3-5a73-4f33-915c-1cb893663efe', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '요구', '008a422f-b415-401c-87f3-bce8ad7c601a', 'L-0099');INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('dd21b4b3-5a73-4f33-915c-1cb893663efe', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', false, '버릴 관계', '웹', now(), 1, '27027823-389b-4df5-84c7-3e5030830129');INSERT INTO mlaa.table_relation_version (rec_id, ver, org_id, parent_id, child_id, card, optional, ident, defer_mode) VALUES ('dd21b4b3-5a73-4f33-915c-1cb893663efe', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '6157cad9-b460-406b-94d4-f17b8862b724', '672dcac5-c7a4-4fba-bd0f-cd53606f3998', '1:1', false, false, '지연 불가');INSERT INTO mlaa.table_relation_column (rec_id, ver, sort_order, org_id, child_id, parent_id) VALUES ('dd21b4b3-5a73-4f33-915c-1cb893663efe', 1, 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', 'd7414547-f12c-47c3-8784-ad0dcc2572af', 'c1a17112-f13d-4129-b150-a969c716f4ca');UPDATE mlaa.record SET trashed_at = now(), trashed_by_id = '27027823-389b-4df5-84c7-3e5030830129', purged_at = now() WHERE id = 'dd21b4b3-5a73-4f33-915c-1cb893663efe';
COMMIT;
-- @end

-- @test 이어서: 줄 표 → 머리 표 차례로 지운다(유지 관리 역할)
-- @as mlaa_maintenance
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
DELETE FROM mlaa.table_relation_column WHERE rec_id = 'dd21b4b3-5a73-4f33-915c-1cb893663efe'; DELETE FROM mlaa.table_relation_version WHERE rec_id = 'dd21b4b3-5a73-4f33-915c-1cb893663efe'; SELECT count(*) FROM mlaa.table_relation_version WHERE rec_id = 'dd21b4b3-5a73-4f33-915c-1cb893663efe';
COMMIT;
-- @end
