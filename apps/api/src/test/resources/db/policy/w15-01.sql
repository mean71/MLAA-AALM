-- DB 정책 시험(고지 문서 불리한 변경 칸) 01
-- 단계 머리: @test 이름 · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 칸: 불리한 변경 — 빈 값 없음 · 기본 거짓 · 설명 있음
-- @as admin
-- @expect ok
-- @want t
SELECT bool_and(a.attnotnull) AND bool_and(pg_get_expr(d.adbin, d.adrelid) = 'false') AND bool_and(col_description(a.attrelid, a.attnum) IS NOT NULL)
FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE a.attrelid = 'mlaa.legal_notice_version'::regclass AND a.attname = 'adverse';
-- @end

-- @test 앱 계정은 불리한 변경 표지를 단 새 버전을 넣는다
-- @as mlaa_app
-- @expect ok
-- @want 1
INSERT INTO mlaa.legal_notice_version (kind, ver, body, effective_at, summary, reconsent, posted_at, adverse)
VALUES ('운영 고지', 901, '본문', now() + interval '30 days', '요지', false, now(), true)
RETURNING 1;
-- @end

-- @test 앱 계정은 게시한 버전의 표지를 고치지 못한다
-- @as mlaa_app
-- @expect fail
UPDATE mlaa.legal_notice_version SET adverse = false WHERE kind = '운영 고지' AND ver = 901;
-- @end

-- @test 앱 계정은 고객 조직 수 함수를 부른다(가입자가 있는지 — 안내 기간 판정)
-- @as mlaa_app
-- @expect ok
-- @want 0
SELECT mlaa.customer_org_count_except(NULL);
-- @end
