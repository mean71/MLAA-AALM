-- DB 정책 시험(기획 · 요구 + 데이터 설계) 09 — 독립 표 — 지표 측정 · API 밖 사용처 · 조사 결론(테이블 버전을 올리지 않는다)
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 조사 결론을 두 번 적어도 테이블 버전은 그대로(추가만 — 변경 번호만 오름)
-- @as mlaa_app
-- @expect ok
-- @want 2/1
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.outside_write_finding (table_id, ver, org_id, outside_write, change_class, by_id, at) VALUES ('6157cad9-b460-406b-94d4-f17b8862b724', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '미확인', '보완', '27027823-389b-4df5-84c7-3e5030830129', now());INSERT INTO mlaa.outside_write_finding (table_id, ver, org_id, outside_write, change_class, by_id, at) VALUES ('6157cad9-b460-406b-94d4-f17b8862b724', 2, 'ae233516-3b03-469e-88ec-a5c712d4d95f', '미확인', '보완', '27027823-389b-4df5-84c7-3e5030830129', now());SELECT (SELECT max(ver) FROM mlaa.outside_write_finding WHERE table_id = '6157cad9-b460-406b-94d4-f17b8862b724') || '/' || (SELECT max(ver) FROM mlaa.record_version WHERE rec_id = '6157cad9-b460-406b-94d4-f17b8862b724');
COMMIT;
-- @end

-- @test 조사 결론 줄은 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
UPDATE mlaa.outside_write_finding SET ow_basis = 'x';
COMMIT;
-- @end
