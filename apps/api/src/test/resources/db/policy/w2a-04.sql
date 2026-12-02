-- DB 정책 시험(기획 · 요구 + 데이터 설계) 04 — 데이터 설계 구조 — 종류 표
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 테이블 · 컬럼 · 관계 · 관계 컬럼 짝(같은 조직 복합 외래 키)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.data_table_version (rec_id, ver, org_id, lname, type, view) VALUES ('6157cad9-b460-406b-94d4-f17b8862b724', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '주문', '기본', '둘 다');INSERT INTO mlaa.data_table_version (rec_id, ver, org_id, lname, type, view) VALUES ('672dcac5-c7a4-4fba-bd0f-cd53606f3998', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '주문 줄', '기본', '둘 다');INSERT INTO mlaa.data_column_version (rec_id, ver, org_id, table_id, sort_order, lname, is_not_null, pii, enc, view) VALUES ('c1a17112-f13d-4129-b150-a969c716f4ca', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '6157cad9-b460-406b-94d4-f17b8862b724', 1, '주문 ID', false, false, false, '둘 다');INSERT INTO mlaa.data_column_version (rec_id, ver, org_id, table_id, sort_order, lname, is_not_null, fk_id, pii, enc, view) VALUES ('d7414547-f12c-47c3-8784-ad0dcc2572af', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '672dcac5-c7a4-4fba-bd0f-cd53606f3998', 1, '주문 ID', false, 'c1a17112-f13d-4129-b150-a969c716f4ca', false, false, '둘 다');INSERT INTO mlaa.table_relation_version (rec_id, ver, org_id, parent_id, child_id, card, optional, ident, defer_mode) VALUES ('6c053000-2301-4203-a1ef-1f700fd02dd5', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '6157cad9-b460-406b-94d4-f17b8862b724', '672dcac5-c7a4-4fba-bd0f-cd53606f3998', '1:1', false, false, '지연 불가');INSERT INTO mlaa.table_relation_column (rec_id, ver, sort_order, org_id, child_id, parent_id) VALUES ('6c053000-2301-4203-a1ef-1f700fd02dd5', 1, 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', 'd7414547-f12c-47c3-8784-ad0dcc2572af', 'c1a17112-f13d-4129-b150-a969c716f4ca');
COMMIT;
-- @end

-- @test 종류 표의 줄은 기록 버전이 있어야 넣는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.data_table_version (rec_id, ver, org_id, lname, type, view) VALUES ('6157cad9-b460-406b-94d4-f17b8862b724', 7, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '없는 버전', '기본', '둘 다');
COMMIT;
-- @end

-- @test 조직 1의 관계 컬럼 짝이 조직 2의 컬럼을 가리키지 못한다
-- @as admin
-- @expect fail
BEGIN;
INSERT INTO mlaa.table_relation_column (rec_id, ver, sort_order, org_id, child_id, parent_id) VALUES ('6c053000-2301-4203-a1ef-1f700fd02dd5', 1, 2, 'ae233516-3b03-469e-88ec-a5c712d4d95f', 'd7414547-f12c-47c3-8784-ad0dcc2572af', '87869155-bc9a-499d-950c-8015cd10554c');
COMMIT;
-- @end

-- @test 조직 2 맥락에서는 조직 1의 테이블 줄이 안 보인다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '04992ed9-aa72-4365-a854-112aebcf79ba';
SELECT count(*) FROM mlaa.data_table_version;
COMMIT;
-- @end

-- @test 테이블의 컬럼 표(집합 조회 — 색인)
-- @as mlaa_app
-- @expect ok
-- @want 1
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
SELECT count(*) FROM mlaa.data_column_version WHERE org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f' AND table_id = '6157cad9-b460-406b-94d4-f17b8862b724';
COMMIT;
-- @end

-- @test 넣는 순서 계산(재귀 질의 — 부모 → 자식)
-- @as mlaa_app
-- @expect ok
-- @want 0,1
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
WITH RECURSIVE o AS (SELECT t.rec_id, 0 AS d FROM mlaa.data_table_version t WHERE NOT EXISTS (SELECT 1 FROM mlaa.table_relation_version r WHERE r.child_id = t.rec_id) UNION ALL SELECT r.child_id, o.d + 1 FROM mlaa.table_relation_version r JOIN o ON o.rec_id = r.parent_id) SELECT string_agg(d::text, ',' ORDER BY d) FROM o;
COMMIT;
-- @end
