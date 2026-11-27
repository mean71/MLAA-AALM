-- DB 정책 시험(기획 · 요구 + 데이터 설계) 06 — 용량 산정 · 전환 대응 — 서버 계산
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 용량 산정 머리 · 줄(숫자 칸) → 합산
-- @as mlaa_app
-- @expect ok
-- @want 700000
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.capacity_estimate_version (rec_id, ver, org_id, base_at, period, period_unit, store_id, calc_ver, index_mode, scope_kind) VALUES ('aebe94ff-c8dd-4c9c-9eff-83582e888a7d', 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', now(), 12, '일', '6157cad9-b460-406b-94d4-f17b8862b724', 'x', '줄마다 적음', '전체');INSERT INTO mlaa.capacity_estimate_line (rec_id, ver, table_id, org_id, table_ver, growth, row_size, row_kind, scope) VALUES ('aebe94ff-c8dd-4c9c-9eff-83582e888a7d', 1, '6157cad9-b460-406b-94d4-f17b8862b724', 'ae233516-3b03-469e-88ec-a5c712d4d95f', 1, 1000, 200, '실측', '포함');INSERT INTO mlaa.capacity_estimate_line (rec_id, ver, table_id, org_id, table_ver, growth, row_size, row_kind, scope) VALUES ('aebe94ff-c8dd-4c9c-9eff-83582e888a7d', 1, '672dcac5-c7a4-4fba-bd0f-cd53606f3998', 'ae233516-3b03-469e-88ec-a5c712d4d95f', 1, 5000, 100, '실측', '포함');SELECT sum(growth::bigint * row_size) FROM mlaa.capacity_estimate_line WHERE rec_id = 'aebe94ff-c8dd-4c9c-9eff-83582e888a7d' AND ver = 1;
COMMIT;
-- @end

-- @test 전환 대응 줄 → 대응이 빠진 대상 컬럼 계산(대상 컬럼 전체 − 대응된 컬럼)
-- @as mlaa_app
-- @expect ok
-- @want 1
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.migration_mapping_line (rec_id, ver, no, org_id, tgt_col_id, kind) VALUES ('44cbb16d-3c8c-4872-ae19-7b34cef91af3', 1, 1, 'ae233516-3b03-469e-88ec-a5c712d4d95f', 'c1a17112-f13d-4129-b150-a969c716f4ca', '옮김');SELECT count(*) FROM mlaa.data_column_version c WHERE c.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f' AND NOT EXISTS (SELECT 1 FROM mlaa.migration_mapping_line m WHERE m.rec_id = '44cbb16d-3c8c-4872-ae19-7b34cef91af3' AND m.ver = 1 AND m.tgt_col_id = c.rec_id);
COMMIT;
-- @end
