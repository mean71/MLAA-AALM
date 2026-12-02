-- DB 정책 시험(기획 · 요구 + 데이터 설계) 05 — 테이블 구성 승인 → 승인본 계산의 셋째 길
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @do 다음 단계가 쓰는 값을 읽음
-- @as admin
SELECT id FROM mlaa.account_link WHERE acc_id = '27027823-389b-4df5-84c7-3e5030830129';
-- @end

-- @test 도전값의 대상 종류 값에 「테이블 구성」이 있다
-- @as admin
-- @expect ok
-- @want 1
SELECT count(*) FROM pg_constraint WHERE conrelid = 'mlaa.approval_challenge'::regclass
  AND pg_get_constraintdef(oid) LIKE '%target_kind%' AND pg_get_constraintdef(oid) LIKE '%''테이블 구성''%';
-- @end

-- @test 승인본 계산: 승인 전에는 테이블 · 컬럼이 승인본이 아니다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
SELECT count(*) FROM mlaa.v_record_approved WHERE rec_id IN ('6157cad9-b460-406b-94d4-f17b8862b724', 'c1a17112-f13d-4129-b150-a969c716f4ca');
COMMIT;
-- @end

-- @test 테이블 구성 고정(머리 + 구성 줄) → 도전값 → 승인 기록에 승인한 구성을 적는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
INSERT INTO mlaa.table_composition (id, org_id, table_id, table_ver, hash, rule) VALUES ('8d6e3045-b9b2-41f5-abb7-0531ee132ac6', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '6157cad9-b460-406b-94d4-f17b8862b724', 1, decode(md5(random()::text) || md5(random()::text), 'hex'), 'x');INSERT INTO mlaa.table_composition_member (cmp_id, rec_id, org_id, ver, ref) VALUES ('8d6e3045-b9b2-41f5-abb7-0531ee132ac6', 'c1a17112-f13d-4129-b150-a969c716f4ca', 'ae233516-3b03-469e-88ec-a5c712d4d95f', 1, false);INSERT INTO mlaa.table_composition_member (cmp_id, rec_id, org_id, ver, ref) VALUES ('8d6e3045-b9b2-41f5-abb7-0531ee132ac6', 'd7414547-f12c-47c3-8784-ad0dcc2572af', 'ae233516-3b03-469e-88ec-a5c712d4d95f', 1, true);INSERT INTO mlaa.approval_challenge (id, org_id, target_kind, target_id, target_ver, issued_at, requester_id, scope) VALUES ('f57c3305-e888-4f20-86d2-34398cc96e53', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '테이블 구성', '8d6e3045-b9b2-41f5-abb7-0531ee132ac6', 1, now(), '27027823-389b-4df5-84c7-3e5030830129', '03476dcc-a2f1-423a-ab77-86639ee998ea');INSERT INTO mlaa.approval (id, org_id, challenge, link_id, method, screen_ver, self, action_id, basis_kind, at, tcmp_id) VALUES ('cf2ae33d-a6d7-415d-b261-e1b3fd366cca', 'ae233516-3b03-469e-88ec-a5c712d4d95f', 'f57c3305-e888-4f20-86d2-34398cc96e53', '3a5c59bf-fcb3-4d8c-8070-a349de4530f7', '패스키(같은 패스키 재확인)', 1, false, 'P-REQ-WRITE', '할당', now(), '8d6e3045-b9b2-41f5-abb7-0531ee132ac6');
COMMIT;
-- @end

-- @test 승인본 계산의 셋째 길: 테이블 머리와 참조 아닌 구성 줄만 승인본(참조로만 든 컬럼은 아님)
-- @as mlaa_app
-- @expect ok
-- @want 2/0
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
SELECT count(*) || '/' || count(*) FILTER (WHERE rec_id = 'd7414547-f12c-47c3-8784-ad0dcc2572af') FROM mlaa.v_record_approved WHERE rec_id IN ('6157cad9-b460-406b-94d4-f17b8862b724', 'c1a17112-f13d-4129-b150-a969c716f4ca', 'd7414547-f12c-47c3-8784-ad0dcc2572af');
COMMIT;
-- @end

-- @test 테이블 구성은 고치지 못한다(추가만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'ae233516-3b03-469e-88ec-a5c712d4d95f';
UPDATE mlaa.table_composition SET table_ver = 2 WHERE id = '8d6e3045-b9b2-41f5-abb7-0531ee132ac6';
COMMIT;
-- @end

-- @test 조직 1의 승인 기록이 조직 2의 구성을 가리키지 못한다
-- @as admin
-- @expect fail
BEGIN;
INSERT INTO mlaa.approval (id, org_id, challenge, link_id, method, screen_ver, self, action_id, basis_kind, at, tcmp_id) VALUES ('1da46570-9281-43c1-a34d-3cfa47d0e930', 'ae233516-3b03-469e-88ec-a5c712d4d95f', '1dc740c0-5984-47ee-917a-d9f81c59c529', '3a5c59bf-fcb3-4d8c-8070-a349de4530f7', '패스키(같은 패스키 재확인)', 1, false, 'P-REQ-WRITE', '할당', now(), 'a5695a6a-7614-41b1-8e18-8a4c7d09e3b7');
COMMIT;
-- @end
