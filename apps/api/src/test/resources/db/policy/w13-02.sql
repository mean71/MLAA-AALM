-- DB 정책 시험(가입 초대 — 메모 칸 · 초대 사건 읽기 함수) 02 — 01이 넣은 운영 조직 · 서비스 관리자 계정 둘(할당 있음 c0 · 회수됨 c1)을 쓴다
-- 단계 머리: @test 이름 · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 초대 사건 읽기 함수 — 정의자 권한 · 검색 경로 고정 · 모두에게 준 실행 권한 없음 · 앱 역할만 실행
-- @as admin
-- @expect ok
-- @want 1
SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'mlaa' AND p.proname = 'signup_invitation_events'
  AND p.prosecdef
  AND p.proconfig::text LIKE '%search_path=mlaa%'
  AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) x WHERE x.grantee = 0)
  AND has_function_privilege('mlaa_app', p.oid, 'EXECUTE')
  AND NOT has_function_privilege('mlaa_maintenance', p.oid, 'EXECUTE');
-- @end

-- @test 앱 계정이 메모가 든 초대 줄과 발급 · 회수 사건을 넣는다
-- @as mlaa_app
-- @expect ok
INSERT INTO mlaa.signup_invitation (id, code, expire, issuer_id, memo)
VALUES ('1d000000-0000-4000-8000-000000000a01', decode(repeat('ab', 32), 'hex'), now() + interval '7 days',
        '1d000000-0000-4000-8000-0000000000c0', '3월 행사');
INSERT INTO mlaa.outside_event (id, kind, op_id, action_id, target, at)
VALUES ('1d000000-0000-4000-8000-000000000a11', '가입 초대 발급', '1d000000-0000-4000-8000-0000000000c0', 'P-OP-INVITE',
        '1d000000-0000-4000-8000-000000000a01', now());
INSERT INTO mlaa.outside_event (id, kind, op_id, action_id, target, reason, at)
VALUES ('1d000000-0000-4000-8000-000000000a12', '가입 초대 회수', '1d000000-0000-4000-8000-0000000000c0', 'P-OP-INVITE',
        '1d000000-0000-4000-8000-000000000a01', '잘못 보냄', now());
-- @end

-- @test 500자를 넘는 메모는 거부된다
-- @as mlaa_app
-- @expect fail
UPDATE mlaa.signup_invitation SET memo = repeat('가', 501) WHERE id = '1d000000-0000-4000-8000-000000000a01';
-- @end

-- @test 앱 계정은 조직 밖 사건 표를 직접 읽지 못한다
-- @as mlaa_app
-- @expect fail
SELECT count(*) FROM mlaa.outside_event;
-- @end

-- @test 함수는 넘겨받은 초대의 발급 · 회수 사건만 돌려준다(운영 제어 바꿈 같은 다른 사건은 없음)
-- @as mlaa_app
-- @expect ok
-- @want 2
SELECT count(*) FROM mlaa.signup_invitation_events('1d000000-0000-4000-8000-0000000000c0',
  ARRAY['1d000000-0000-4000-8000-000000000a01']::uuid[])
WHERE kind IN ('가입 초대 발급', '가입 초대 회수');
-- @end

-- @test 회수 사건의 이유가 함께 온다
-- @as mlaa_app
-- @expect ok
-- @want 잘못 보냄
SELECT reason FROM mlaa.signup_invitation_events('1d000000-0000-4000-8000-0000000000c0',
  ARRAY['1d000000-0000-4000-8000-000000000a01']::uuid[])
WHERE kind = '가입 초대 회수';
-- @end

-- @test 넘기지 않은 초대의 사건은 오지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
SELECT count(*) FROM mlaa.signup_invitation_events('1d000000-0000-4000-8000-0000000000c0',
  ARRAY['1d000000-0000-4000-8000-000000000a99']::uuid[]);
-- @end

-- @test 할당이 회수된 서비스 관리자 계정은 거부된다
-- @as mlaa_app
-- @expect fail
SELECT count(*) FROM mlaa.signup_invitation_events('1d000000-0000-4000-8000-0000000000c1',
  ARRAY['1d000000-0000-4000-8000-000000000a01']::uuid[]);
-- @end

-- @test 고객 조직의 소유자 계정은 거부된다
-- @as mlaa_app
-- @expect fail
SELECT count(*) FROM mlaa.signup_invitation_events('1d000000-0000-4000-8000-0000000000b1',
  ARRAY['1d000000-0000-4000-8000-000000000a01']::uuid[]);
-- @end
