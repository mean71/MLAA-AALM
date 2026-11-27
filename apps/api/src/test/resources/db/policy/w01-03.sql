-- DB 정책 시험 03 — 조직 경계(행 단위 격리)
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 앱 역할 · 조직 1 맥락: 구성원이 조직 1 것만 보인다
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
SELECT count(*) FROM mlaa.member;
COMMIT;
-- @end

-- @test 앱 역할 · 조직 2 맥락: 조직 2 것만
-- @as mlaa_app
-- @expect ok
-- @want 1
BEGIN;
SET LOCAL app.org_id = 'e969aefe-0387-4759-b6fb-2007f22bcc4b';
SELECT count(*) FROM mlaa.member;
COMMIT;
-- @end

-- @test 앱 역할 · 조직 맥락 없음: 한 줄도 안 보인다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SELECT count(*) FROM mlaa.member;
COMMIT;
-- @end

-- @test 표의 주인(이전 역할)도 조직 맥락 없이는 한 줄도 못 본다(FORCE)
-- @as mlaa_migrator
-- @expect ok
-- @want 0
BEGIN;
SELECT count(*) FROM mlaa.member;
COMMIT;
-- @end

-- @test 16진 글이 대문자여도 인증 범위 찾기가 된다
-- @as mlaa_app
-- @expect ok
-- @want t
BEGIN;
SELECT mlaa.auth_key() IS NOT NULL FROM (SELECT set_config('app.scope', 'auth', true), set_config('app.auth_key', 'AABB', true)) s;
COMMIT;
-- @end

-- @test 조직 1 맥락에서 조직 2의 줄을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.team (id, org_id, name, ver) VALUES ('c2a3bcfc-53de-4555-a666-fca0271ae5f0', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', '침범', 1);
COMMIT;
-- @end

-- @test 팀 둘 만들기(상위 팀)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.team (id, org_id, name, ver) VALUES ('879b9fa0-ddfe-4d82-9d77-4ca076d051b3', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '개발', 1);INSERT INTO mlaa.team (id, org_id, name, ver, parent_id) VALUES ('debcf900-27e3-4496-968a-a654840c4503', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '백엔드', 1, '879b9fa0-ddfe-4d82-9d77-4ca076d051b3');
COMMIT;
-- @end

-- @test 같은 조직 복합 외래 키: 조직 1의 팀 소속이 조직 2의 구성원을 가리키지 못한다
-- @as admin
-- @expect fail
BEGIN;
INSERT INTO mlaa.team_membership (id, org_id, team_id, mem_id, joined_at) VALUES ('234115e5-bb43-45ab-bd54-779e285ce859', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '879b9fa0-ddfe-4d82-9d77-4ca076d051b3', '0911b170-c327-4f9f-8391-a4215a07dbe2', now());
COMMIT;
-- @end

-- @test 팀 이름은 조직 안에서 겹치지 않는다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
INSERT INTO mlaa.team (id, org_id, name, ver) VALUES ('435eb081-5ec0-486f-b571-855d32bb102f', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '개발', 1);
COMMIT;
-- @end

-- @test 자기 자신을 상위 팀으로 두지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc';
UPDATE mlaa.team SET parent_id = id WHERE id = '879b9fa0-ddfe-4d82-9d77-4ca076d051b3';
COMMIT;
-- @end

-- @do 다음 단계가 쓰는 값을 읽음
-- @as admin
SELECT id FROM mlaa.account_link WHERE acc_id = '80577fbf-bd55-4b35-87c2-bfb5443a47b4';
-- @end

-- @do 다음 단계가 쓰는 값을 읽음
-- @as admin
SELECT id FROM mlaa.account_link WHERE acc_id = 'cf072d23-eb97-43f1-bd77-3fce4d045f71';
-- @end

-- @test 세션 한 줄씩(조직 1 · 조직 2)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.login_session (id, org_id, token, link_id, start, last, device) VALUES ('151ebe0b-f327-4419-b2b7-3972e87c6ef7', 'a423f58e-77b8-438a-b572-6d278f7b17cc', decode('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'hex'), 'f459dd2d-22d7-4300-8ea0-ebe88b0b057b', now(), now(), 'Chrome · Windows');INSERT INTO mlaa.login_session (id, org_id, token, link_id, start, last) VALUES ('5a3ca4e9-b351-4c1e-86fb-7624f7880841', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', decode('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'hex'), 'e99f56d6-969e-416e-83ec-99e0578b572f', now(), now());
COMMIT;
-- @end

-- @test 조직 맥락 없이는 세션이 안 보인다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SELECT count(*) FROM mlaa.login_session;
COMMIT;
-- @end

-- @test 인증 범위 + 그 토큰: 그 세션 한 줄만 보인다(조직을 넘어 다른 세션은 안 보임)
-- @as mlaa_app
-- @expect ok
-- @want 1
BEGIN;
SET LOCAL app.scope = 'auth'; SET LOCAL app.auth_key = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; SELECT count(*) FROM mlaa.login_session;
COMMIT;
-- @end

-- @test 인증 범위만 걸고 찾는 값이 없으면 0줄
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.scope = 'auth'; SELECT count(*) FROM mlaa.login_session;
COMMIT;
-- @end

-- @test 찾는 값만 걸고 인증 범위가 아니면 0줄
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.auth_key = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; SELECT count(*) FROM mlaa.login_session;
COMMIT;
-- @end

-- @test 인증 범위여도 구성원 같은 다른 표는 안 보인다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.scope = 'auth'; SET LOCAL app.auth_key = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; SELECT count(*) FROM mlaa.member;
COMMIT;
-- @end

-- @test 인증 범위에서는 세션을 고치지 못한다(읽기만)
-- @as mlaa_app
-- @expect ok
-- @want 
BEGIN;
SET LOCAL app.scope = 'auth'; SET LOCAL app.auth_key = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; UPDATE mlaa.login_session SET revoked_at = now() WHERE id = '151ebe0b-f327-4419-b2b7-3972e87c6ef7' RETURNING 1;
COMMIT;
-- @end

-- @test 가입 ① 번호 보내기 — 조직이 아직 없어 조직 칸이 빈 줄(인증 범위 · 흐름 값)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.scope = 'auth'; SET LOCAL app.auth_key = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc'; INSERT INTO mlaa.email_code (id, org_id, addr_hash, code_hash, expire, tries, sent_at, mail_state, intent, purpose, flow_hash) VALUES ('465dac90-45d8-4405-81d3-296a1e536c0b', NULL, decode(md5(random()::text) || md5(random()::text), 'hex'), decode(md5(random()::text) || md5(random()::text), 'hex'), now(), 1, now(), '보냄', 'f6a153a1-258a-49e7-b8af-31feb81fe4f1', '가입', decode('cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 'hex'));
COMMIT;
-- @end

-- @test 가입 용도가 아닌데 조직 칸이 비면 막힌다
-- @as admin
-- @expect fail
BEGIN;
INSERT INTO mlaa.email_code (id, org_id, addr_hash, code_hash, expire, tries, sent_at, mail_state, intent, purpose, flow_hash) VALUES ('597dba1a-b5ed-43b5-8bec-5a07dd658e5d', NULL, decode(md5(random()::text) || md5(random()::text), 'hex'), decode(md5(random()::text) || md5(random()::text), 'hex'), now(), 1, now(), '보냄', '4e872fd9-83ba-423a-b01a-11c8221abffb', '활성화', decode(md5(random()::text) || md5(random()::text), 'hex'));
COMMIT;
-- @end

-- @test 흐름 값이 다르면 그 번호 줄을 넣지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.scope = 'auth'; SET LOCAL app.auth_key = 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd'; INSERT INTO mlaa.email_code (id, org_id, addr_hash, code_hash, expire, tries, sent_at, mail_state, intent, purpose, flow_hash) VALUES ('32c95884-f3b8-4a36-a0c3-5768aef5d342', NULL, decode(md5(random()::text) || md5(random()::text), 'hex'), decode(md5(random()::text) || md5(random()::text), 'hex'), now(), 1, now(), '보냄', 'ecef5ca4-6364-41c3-b73b-1d9c6b4eb1ec', '가입', decode('cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 'hex'));
COMMIT;
-- @end

-- @test 가입 ② 번호 확인 — 시도 수를 올리고 쓴 시각을 적는다
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
SET LOCAL app.scope = 'auth'; SET LOCAL app.auth_key = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc'; UPDATE mlaa.email_code SET tries = tries + 1, used_at = now() WHERE id = '465dac90-45d8-4405-81d3-296a1e536c0b' RETURNING tries;
COMMIT;
-- @end

-- @test 가입 ③ 조직 · 계정 · 구성원 · 연결 — 새 조직 ID를 앱이 만들어 그 값으로 조직 맥락을 건다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = 'bc20da87-cfb0-4a34-88c2-58cf8550a7c4';
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('bc20da87-cfb0-4a34-88c2-58cf8550a7c4', '새 조직', '운영 조직', 'ca766b95-74a6-44ca-9414-f33ddaa03bdd', 'x', 1, 1);INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('ca766b95-74a6-44ca-9414-f33ddaa03bdd', 'bc20da87-cfb0-4a34-88c2-58cf8550a7c4', '작업', 1);INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('6d6e755b-497c-4b37-be35-53331e427b45', 'bc20da87-cfb0-4a34-88c2-58cf8550a7c4', 'new@example.test', '가입자', 1);INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES ('800b4d07-cfc6-43fc-ac24-72219d341f52', 'bc20da87-cfb0-4a34-88c2-58cf8550a7c4', 'ca766b95-74a6-44ca-9414-f33ddaa03bdd', '6d6e755b-497c-4b37-be35-53331e427b45', now());
COMMIT;
-- @end

-- @test 조직 밖 사건: 앱은 넣기만 된다
-- @as mlaa_app
-- @expect ok
BEGIN;
INSERT INTO mlaa.outside_event (id, kind, at) VALUES ('be00b93e-fb1b-45a5-a68f-5606cf45c1dc', '로그인 실패(계정 모름)', now());
COMMIT;
-- @end

-- @test 조직 밖 사건: 앱은 읽지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SELECT count(*) FROM mlaa.outside_event;
COMMIT;
-- @end

-- @test 조직 밖 사건의 수는 셈 함수로만
-- @as mlaa_app
-- @expect ok
-- @want 1
BEGIN;
SELECT mlaa.outside_event_count('로그인 실패(계정 모름)', now() - interval '1 day');
COMMIT;
-- @end

-- @test 운영 제어의 지금 값: 앱은 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
INSERT INTO mlaa.service_control_current VALUES ('일반 메일', '켬', gen_random_uuid(), now());
COMMIT;
-- @end

-- @test 보내기 제한의 셈: 같은 창에 다시 오면 수를 올린다
-- @as mlaa_app
-- @expect ok
-- @want 2
BEGIN;
INSERT INTO mlaa.rate_counter (bucket, key_hash, window_start) VALUES ('email-code', decode(repeat('ee', 32), 'hex'), date_trunc('hour', now())) ON CONFLICT (bucket, key_hash, window_start) DO UPDATE SET hits = mlaa.rate_counter.hits + 1;INSERT INTO mlaa.rate_counter (bucket, key_hash, window_start) VALUES ('email-code', decode(repeat('ee', 32), 'hex'), date_trunc('hour', now())) ON CONFLICT (bucket, key_hash, window_start) DO UPDATE SET hits = mlaa.rate_counter.hits + 1;SELECT hits FROM mlaa.rate_counter;
COMMIT;
-- @end
