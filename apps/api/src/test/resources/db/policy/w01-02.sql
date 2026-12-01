-- DB 정책 시험 02 — 씨앗 — 조직 둘(가입 한 번이 한 트랜잭션: 조직 ↔ 소유자 계정의 지연 외래 키)
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 가입 한 트랜잭션 — 시연 조직(조직 → 계정 → 구성원 → 연결)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('a423f58e-77b8-438a-b572-6d278f7b17cc', '시연 조직', '고객 조직', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', 'x', 1, 1);INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('80577fbf-bd55-4b35-87c2-bfb5443a47b4', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '작업', 1);INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('aa6ba2c6-3c24-4072-99f1-109ae498f80b', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'owner@example.test', '소유자', 1);INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES ('f459dd2d-22d7-4300-8ea0-ebe88b0b057b', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', 'aa6ba2c6-3c24-4072-99f1-109ae498f80b', now());
COMMIT;
-- @end

-- @test 가입 한 트랜잭션 — 다른 조직(조직 → 계정 → 구성원 → 연결)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('e969aefe-0387-4759-b6fb-2007f22bcc4b', '다른 조직', '고객 조직', 'cf072d23-eb97-43f1-bd77-3fce4d045f71', 'x', 1, 1);INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('cf072d23-eb97-43f1-bd77-3fce4d045f71', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', '작업', 1);INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('0911b170-c327-4f9f-8391-a4215a07dbe2', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', 'owner@example.test', '소유자', 1);INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES ('e99f56d6-969e-416e-83ec-99e0578b572f', 'e969aefe-0387-4759-b6fb-2007f22bcc4b', 'cf072d23-eb97-43f1-bd77-3fce4d045f71', '0911b170-c327-4f9f-8391-a4215a07dbe2', now());
COMMIT;
-- @end

-- @test 조직만 넣고 소유자 계정이 없으면 커밋에서 막힘(지연 외래 키)
-- @as admin
-- @expect fail
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('358aac62-ee7d-489a-8d0c-4b602e1406b1', 'x', '고객 조직', '2d85b28b-8b08-4d32-b4f1-edc6b8ee1c15', 'x', 1, 1);
COMMIT;
-- @end

-- @test 업무 계정 · 구성원 하나 더(조직 1)
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.account (id, org_id, kind, issuer_id, ver) VALUES ('e77f84f1-dc3f-4e3e-92bf-f966fa1667e1', 'a423f58e-77b8-438a-b572-6d278f7b17cc', '작업', '80577fbf-bd55-4b35-87c2-bfb5443a47b4', 1);INSERT INTO mlaa.member (id, org_id, email, name, ver, phone) VALUES ('248fb05e-77dd-4f70-a317-b158030fd023', 'a423f58e-77b8-438a-b572-6d278f7b17cc', 'ed@example.test', '편집자', 1, '+821012345678');
COMMIT;
-- @end
