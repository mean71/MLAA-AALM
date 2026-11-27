-- DB 정책 시험(패스키 자격과 사용자 핸들) 01
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 씨앗: 조직 · 소유자 계정 · 구성원 · 연결
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('14a8cad9-5623-4500-9706-ebded9c65b58', '조직 14a8', '운영 조직', '31da677d-c1f9-4910-8c11-8aecac516c89', 'x', 1, 1);INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('31da677d-c1f9-4910-8c11-8aecac516c89', '14a8cad9-5623-4500-9706-ebded9c65b58', '작업', 1);INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('b44d2a06-a4a3-44b2-b8e2-0fe2f589b55b', '14a8cad9-5623-4500-9706-ebded9c65b58', 'o@example.test', '소유자', 1);INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES ('6d221af8-86b2-432d-a206-09b4e8a7beaa', '14a8cad9-5623-4500-9706-ebded9c65b58', '31da677d-c1f9-4910-8c11-8aecac516c89', 'b44d2a06-a4a3-44b2-b8e2-0fe2f589b55b', now());
COMMIT;
-- @end

-- @test 씨앗: 조직 · 소유자 계정 · 구성원 · 연결
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('1c98df7c-e4f6-4d72-88ad-7faa495663d0', '조직 1c98', '운영 조직', 'e5d07045-43d4-4cf9-958c-3a37588665e7', 'x', 1, 1);INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('e5d07045-43d4-4cf9-958c-3a37588665e7', '1c98df7c-e4f6-4d72-88ad-7faa495663d0', '작업', 1);INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('8c6e251b-855c-4201-8a62-df6e6959e5ce', '1c98df7c-e4f6-4d72-88ad-7faa495663d0', 'o@example.test', '소유자', 1);INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES ('d65f42c0-6fef-44a2-ad49-3a344d617e9c', '1c98df7c-e4f6-4d72-88ad-7faa495663d0', 'e5d07045-43d4-4cf9-958c-3a37588665e7', '8c6e251b-855c-4201-8a62-df6e6959e5ce', now());
COMMIT;
-- @end

-- @test 있던 계정에 사용자 핸들이 저절로 들어갔다(32바이트, 계정마다 다름)
-- @as admin
-- @expect ok
-- @want 2/32
BEGIN;
SELECT (SELECT count(DISTINCT user_handle) FROM mlaa.account) || '/' || (SELECT min(octet_length(user_handle)) FROM mlaa.account);
COMMIT;
-- @end

-- @test 사용자 핸들은 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.account SET user_handle = decode(repeat('00', 32), 'hex');
COMMIT;
-- @end

-- @test 다른 칸은 고칠 수 있다(계정 버전)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.account SET ver = ver + 1;
COMMIT;
-- @end

-- @test 자격을 등록한다(증명 객체 · 전송 수단 · 플래그 · 이름)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
INSERT INTO mlaa.authenticator (id, org_id, link_id, kind, pubkey, added_at, cred_id, attestation_object, client_data_json, transports, uv_initialized, backup_eligible, backup_state, label) VALUES ('df49b713-4f35-474f-8963-d2bb7618631d', '14a8cad9-5623-4500-9706-ebded9c65b58', '6d221af8-86b2-432d-a206-09b4e8a7beaa', '패스키', decode(md5(random()::text) || md5(random()::text), 'hex'), now(), decode('01', 'hex'), decode('a1b2c3', 'hex'), decode('7b7d', 'hex'), ARRAY['internal', 'hybrid'], true, true, true, '내 노트북');
COMMIT;
-- @end

-- @test 증명 객체 없이는 등록하지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
INSERT INTO mlaa.authenticator (id, org_id, link_id, kind, pubkey, added_at, cred_id) VALUES ('b4f27dd2-7ef1-40d4-b3a4-d3115411fb5f', '14a8cad9-5623-4500-9706-ebded9c65b58', '6d221af8-86b2-432d-a206-09b4e8a7beaa', '패스키', decode(md5(random()::text) || md5(random()::text), 'hex'), now(), decode('02', 'hex'));
COMMIT;
-- @end

-- @test 백업될 수 없는 자격에 백업 상태를 켜지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
INSERT INTO mlaa.authenticator (id, org_id, link_id, kind, pubkey, added_at, cred_id, attestation_object, backup_state) VALUES ('b4f27dd2-7ef1-40d4-b3a4-d3115411fb5f', '14a8cad9-5623-4500-9706-ebded9c65b58', '6d221af8-86b2-432d-a206-09b4e8a7beaa', '패스키', decode(md5(random()::text) || md5(random()::text), 'hex'), now(), decode('02', 'hex'), decode('a1b2c3', 'hex'), true);
COMMIT;
-- @end

-- @test 로그인: 자격 ID로 한 줄만 찾는다(조직 맥락 없이 — 인증 범위)
-- @as mlaa_app
-- @expect ok
-- @want 1/0
BEGIN;
SET LOCAL app.scope = 'auth'; SET LOCAL app.auth_key = '01'; SELECT count(*) || '/' || max(sign_count) FROM mlaa.authenticator;
COMMIT;
-- @end

-- @test 로그인: 서명 횟수 · 마지막으로 쓴 때 · 백업 상태를 고쳐 쓴다(찾은 줄의 조직 맥락에서)
-- @as mlaa_app
-- @expect ok
-- @want 7
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET sign_count = 7, last_used = now(), backup_state = false, uv_initialized = true WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d'; SELECT sign_count FROM mlaa.authenticator WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 조직 맥락이 없으면 서명 횟수를 고치지 못한다(0줄)
-- @as mlaa_app
-- @expect ok
-- @want 
BEGIN;
SET LOCAL app.org_id = '1c98df7c-e4f6-4d72-88ad-7faa495663d0';
UPDATE mlaa.authenticator SET sign_count = 9 WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d'; SELECT sign_count FROM mlaa.authenticator WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 공개 키는 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET pubkey = decode('ff', 'hex') WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 자격 ID는 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET cred_id = decode('ff', 'hex') WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 증명 객체는 바꾸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET attestation_object = decode('ff', 'hex') WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 백업 가능 여부는 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET backup_eligible = false WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 서명 횟수는 음수 · 32비트를 넘는 값을 받지 않는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET sign_count = 4294967296 WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 사용자 확인 여부는 참에서 거짓으로 되돌리지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET uv_initialized = false WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 이름을 고친다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET label = '회사 노트북' WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 자격을 지운다(삭제 시각) — 지울 때 증명 객체를 비울 수 있다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET removed_at = now(), attestation_object = NULL, client_data_json = NULL WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 지운 자격은 이름도 서명 횟수도 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET label = 'x', sign_count = 99 WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end

-- @test 지운 자격은 되살리지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '14a8cad9-5623-4500-9706-ebded9c65b58';
UPDATE mlaa.authenticator SET removed_at = NULL, attestation_object = decode('a1', 'hex') WHERE id = 'df49b713-4f35-474f-8963-d2bb7618631d';
COMMIT;
-- @end
