-- DB 정책 시험(기획 · 요구 + 데이터 설계) 07 — 칸 참조 = 추적 링크의 한 종류 · 값 묶음의 식 색인
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @do 다음 단계가 쓰는 값을 읽음
-- @as admin
SELECT (regexp_match(pg_get_constraintdef(oid), $$'([^']*쓰는 조회[^']*)'$$))[1] FROM pg_constraint WHERE conrelid = 'mlaa.trace_link'::regclass AND pg_get_constraintdef(oid) LIKE '%kind%';
-- @end

-- @test 칸 참조 연결: 출발 칸 · 출발 줄 ID(정수)를 적는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind, from_item, from_field) VALUES ('ebfa9eed-bc66-4c3a-bae4-3e8886f7ecc1', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '7d376c06-7682-4d04-9c02-2365c61a3097', 'c1a17112-f13d-4129-b150-a969c716f4ca', 1, '쓰는 조회', 1, 'req.group');
COMMIT;
-- @end

-- @test 같은 (출발, 출발 칸, 줄 ID, 상대, 종류)의 끊지 않은 칸 참조는 하나
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind, from_item, from_field) VALUES ('45ace001-2d96-4284-91de-031f30ff791b', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '7d376c06-7682-4d04-9c02-2365c61a3097', 'c1a17112-f13d-4129-b150-a969c716f4ca', 1, '쓰는 조회', 1, 'req.group');
COMMIT;
-- @end

-- @test 같은 칸이 같은 기록의 다른 줄을 가리키면 따로 된 연결이다(상대 줄 ID가 유일 키에 든다)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind, from_item, to_item, from_field) VALUES ('5a1bf1d5-de62-4409-9801-477525f60e98', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '7d376c06-7682-4d04-9c02-2365c61a3097', 'c1a17112-f13d-4129-b150-a969c716f4ca', 1, '쓰는 조회', 1, 5, 'req.group');
COMMIT;
-- @end

-- @test 사람이 이은 연결(출발 칸 없음)은 같은 짝이어도 따로 둘 수 있다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind) VALUES ('15764ce4-15fc-4e2f-8e33-4ef723619a33', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '7d376c06-7682-4d04-9c02-2365c61a3097', 'c1a17112-f13d-4129-b150-a969c716f4ca', 1, '쓰는 조회');
COMMIT;
-- @end

-- @test 뒤집어 찾기: 이 컬럼을 가리키는 모든 것(사람이 이은 것 + 칸 참조)
-- @as mlaa_app
-- @expect ok
-- @want 3
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
SELECT count(*) FROM mlaa.trace_link WHERE org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f' AND to_id = 'c1a17112-f13d-4129-b150-a969c716f4ca' AND ended_at IS NULL;
COMMIT;
-- @end

-- @plan 값 묶음의 목록 거르기: 분류로 거르면 식 색인을 탄다
-- @as admin
SET enable_seqscan = off; EXPLAIN SELECT rec_id FROM mlaa.record_version WHERE org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f' AND field_values ->> 'req.class' = '기능' AND field_values ? 'req.class';
-- @end
