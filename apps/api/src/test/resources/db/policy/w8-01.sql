-- DB 정책 시험(운영 조직 · 서비스 범위 · 조직 수 함수 · 환경 표지) 01
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다). 운영 조직 고정 ID = 00000000-0000-7000-8000-0000000000f0
-- 단계 머리: @test 이름 · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 운영 조직 하나 색인 · 검사 둘 · 함수 둘(앱 계정 실행 권한) · 환경 표지 표(앱 계정 읽기만)
-- @as admin
-- @expect ok
-- @want 1|2|2|t|f
SELECT (SELECT count(*) FROM pg_indexes WHERE schemaname = 'mlaa' AND indexname = 'ux_organization__operator'),
       (SELECT count(*) FROM pg_constraint WHERE conname IN ('ck_organization__operator_id', 'ck_role_grant__service_scope')),
       (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'mlaa' AND p.proname IN ('customer_org_count_except', 'operator_state')
           AND p.prosecdef AND has_function_privilege('mlaa_app', p.oid, 'EXECUTE')),
       has_table_privilege('mlaa_app', 'mlaa.env_marker', 'SELECT'),
       has_table_privilege('mlaa_app', 'mlaa.env_marker', 'INSERT');
-- @end

-- @test 고정 ID가 아닌 운영 조직은 거부된다
-- @as admin
-- @expect fail
SET session_replication_role = replica;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('8a000000-0000-4000-8000-0000000000a9', '가짜 운영', '운영 조직', '8a000000-0000-4000-8000-0000000000b9', 'Asia/Seoul', 1, 1);
-- @end

-- @do 씨앗: 운영 조직(고정 ID) · 고객 조직 둘 · 서비스 관리자 계정 · 작업 계정 · 연결 (참조 검사는 끄고 넣는다)
-- @as admin
SET session_replication_role = replica;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('00000000-0000-7000-8000-0000000000f0', '운영', '운영 조직', '8a000000-0000-4000-8000-0000000000b0', 'Asia/Seoul', 1, 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('8a000000-0000-4000-8000-0000000000a1', '고객 1', '고객 조직', '8a000000-0000-4000-8000-0000000000b1', 'Asia/Seoul', 1, 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('8a000000-0000-4000-8000-0000000000a2', '고객 2', '고객 조직', '8a000000-0000-4000-8000-0000000000b2', 'Asia/Seoul', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('8a000000-0000-4000-8000-0000000000b0', '00000000-0000-7000-8000-0000000000f0', '소유자', 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('8a000000-0000-4000-8000-0000000000c0', '00000000-0000-7000-8000-0000000000f0', '서비스 관리자', 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('8a000000-0000-4000-8000-0000000000b1', '8a000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('8a000000-0000-4000-8000-0000000000d0', '00000000-0000-7000-8000-0000000000f0', 'ops@example.test', '관리자', 1);
INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES ('8a000000-0000-4000-8000-0000000000e0', '00000000-0000-7000-8000-0000000000f0', '8a000000-0000-4000-8000-0000000000c0', '8a000000-0000-4000-8000-0000000000d0', now());
-- @end

-- @test 운영 조직 둘째 줄은 거부된다(고정 ID가 아니어서 · 하나뿐이어서)
-- @as admin
-- @expect fail
SET session_replication_role = replica;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('8a000000-0000-4000-8000-0000000000a3', '둘째 운영', '운영 조직', '8a000000-0000-4000-8000-0000000000b0', 'Asia/Seoul', 1, 1);
-- @end

-- @test 서비스 관리자 계정 + 서비스 범위 + 운영 조직은 된다
-- @as admin
-- @expect ok
SET session_replication_role = replica;
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind)
VALUES ('8a000000-0000-4000-8000-0000000000f1', '8a000000-0000-4000-8000-0000000000c0', '00000000-0000-7000-8000-0000000000a8', 1, '서비스', '00000000-0000-7000-8000-0000000000f0', '명시 할당', now(), false, '서비스', '서비스 관리자');
-- @end

-- @test 작업 계정 + 서비스 범위는 거부된다
-- @as admin
-- @expect fail
SET session_replication_role = replica;
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind)
VALUES ('8a000000-0000-4000-8000-0000000000f2', '8a000000-0000-4000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000a8', 1, '서비스', '00000000-0000-7000-8000-0000000000f0', '명시 할당', now(), false, '서비스', '작업');
-- @end

-- @test 서비스 관리자 계정 + 프로젝트 범위는 거부된다
-- @as admin
-- @expect fail
SET session_replication_role = replica;
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id, basis_kind, at, same_person, role_class, subject_kind)
VALUES ('8a000000-0000-4000-8000-0000000000f3', '8a000000-0000-4000-8000-0000000000c0', '00000000-0000-7000-8000-0000000000a5', 1, '프로젝트', '8a000000-0000-4000-8000-0000000000aa', '00000000-0000-7000-8000-0000000000f0', '명시 할당', now(), false, '일반', '서비스 관리자');
-- @end

-- @test 고객 조직에서 서비스 범위는 거부된다
-- @as admin
-- @expect fail
SET session_replication_role = replica;
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind)
VALUES ('8a000000-0000-4000-8000-0000000000f4', '8a000000-0000-4000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000a8', 1, '서비스', '8a000000-0000-4000-8000-0000000000a1', '명시 할당', now(), false, '서비스', '서비스 관리자');
-- @end

-- @test 앱 계정은 다른 조직 맥락에서도 목록 밖 고객 조직의 실제 수를 받는다(줄 자체는 0)
-- @as mlaa_app
-- @expect ok
-- @want 2|1|0|1
SET app.org_id = '8a000000-0000-4000-8000-0000000000a1';
SELECT mlaa.customer_org_count_except(ARRAY[]::uuid[]),
       mlaa.customer_org_count_except(ARRAY['8a000000-0000-4000-8000-0000000000a2'::uuid]),
       mlaa.customer_org_count_except(ARRAY['8a000000-0000-4000-8000-0000000000a1'::uuid, '8a000000-0000-4000-8000-0000000000a2'::uuid]),
       (SELECT count(*) FROM mlaa.organization);
-- @end

-- @test 목록이 비어 있음(null)이면 모든 고객 조직을 센다
-- @as mlaa_app
-- @expect ok
-- @want 2
SELECT mlaa.customer_org_count_except(NULL);
-- @end

-- @test 함수는 부른 쪽 트랜잭션의 범위 표지를 그대로 돌려 둔다
-- @as mlaa_app
-- @expect ok
-- @want auth
BEGIN;
SET LOCAL app.scope = 'auth';
SELECT mlaa.customer_org_count_except(NULL);
SELECT operator_exists FROM mlaa.operator_state();
SELECT current_setting('app.scope');
COMMIT;
-- @end

-- @test 운영 조직 상태: 있음 · 서비스 관리자 패스키 0
-- @as mlaa_app
-- @expect ok
-- @want t|0
SELECT operator_exists, admin_passkeys FROM mlaa.operator_state();
-- @end

-- @do 서비스 관리자 계정에 패스키 하나 · 지운 패스키 하나
-- @as admin
SET session_replication_role = replica;
INSERT INTO mlaa.authenticator (id, org_id, link_id, kind, pubkey, added_at, cred_id, attestation_object) VALUES ('8a000000-0000-4000-8000-0000000000e1', '00000000-0000-7000-8000-0000000000f0', '8a000000-0000-4000-8000-0000000000e0', '패스키', '\x01', now(), '\x0a01', '\x01');
INSERT INTO mlaa.authenticator (id, org_id, link_id, kind, pubkey, added_at, removed_at, cred_id) VALUES ('8a000000-0000-4000-8000-0000000000e2', '00000000-0000-7000-8000-0000000000f0', '8a000000-0000-4000-8000-0000000000e0', '패스키', '\x01', now(), now(), '\x0a02');
-- @end

-- @test 운영 조직 상태: 쓰는 패스키만 센다
-- @as mlaa_app
-- @expect ok
-- @want t|1
SELECT operator_exists, admin_passkeys FROM mlaa.operator_state();
-- @end

-- @test 앱 계정이 함수의 범위 표지를 직접 걸어도 다른 조직 줄은 0
-- @as mlaa_app
-- @expect ok
-- @want 0|0
SET app.scope = 'operator-count';
SELECT (SELECT count(*) FROM mlaa.organization), (SELECT count(*) FROM mlaa.account);
-- @end

-- @test 표 주인도 함수 밖에서는 조직 줄을 못 본다
-- @as mlaa_migrator
-- @expect ok
-- @want 0
SELECT count(*) FROM mlaa.organization;
-- @end

-- @test 앱 계정은 환경 표지를 고치지 못한다
-- @as mlaa_app
-- @expect fail
INSERT INTO mlaa.env_marker (env, account_id) VALUES ('prod', 'x');
-- @end

-- @test 환경 표지는 한 줄뿐이다
-- @as admin
-- @expect fail
INSERT INTO mlaa.env_marker (env, account_id) VALUES ('test', '1');
INSERT INTO mlaa.env_marker (env, account_id) VALUES ('prod', '2');
-- @end
