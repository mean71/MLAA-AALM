-- DB 정책 시험(설치 명령의 값) 02 — w8-01이 넣은 운영 조직(고정 ID) · 고객 조직 · 계정을 그대로 쓴다
-- 단계 머리: @test 이름 · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 할당 근거 「설치」 · 설치 사건 셋이 값 목록에 있고 근거 「설치」 검사가 있다
-- @as admin
-- @expect ok
-- @want t|t|1
SELECT pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'role_grant_basis_kind_check')) LIKE '%설치%',
       pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'outside_event_kind_check')) LIKE '%첫 서비스 관리자 링크 다시 보냄%',
       (SELECT count(*) FROM pg_constraint WHERE conname = 'ck_role_grant__install_operator');
-- @end

-- @test 운영 조직 안의 근거 「설치」 할당은 된다(소유자 계정 · 주인 역할)
-- @as admin
-- @expect ok
SET session_replication_role = replica;
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind)
VALUES ('8b000000-0000-4000-8000-0000000000f1', '8a000000-0000-4000-8000-0000000000b0', '00000000-0000-7000-8000-0000000000a1', 1, '조직', '00000000-0000-7000-8000-0000000000f0', '설치', now(), false, '주인', '소유자');
-- @end

-- @test 고객 조직의 근거 「설치」 할당은 거부된다
-- @as admin
-- @expect fail
SET session_replication_role = replica;
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind)
VALUES ('8b000000-0000-4000-8000-0000000000f2', '8a000000-0000-4000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000a2', 1, '조직', '8a000000-0000-4000-8000-0000000000a1', '설치', now(), false, '일반', '작업');
-- @end

-- @test 설치 사건 셋은 행위 · 서비스 관리자 칸 없이 들어간다(앱 계정 — 넣기만)
-- @as mlaa_app
-- @expect ok
INSERT INTO mlaa.outside_event (id, kind, target, basis, at) VALUES
  ('8b000000-0000-4000-8000-0000000000e1', '운영 조직 준비', '00000000-0000-7000-8000-0000000000f0', '설치 명령', now()),
  ('8b000000-0000-4000-8000-0000000000e2', '첫 서비스 관리자 발급', '8a000000-0000-4000-8000-0000000000c0', '설치 명령', now()),
  ('8b000000-0000-4000-8000-0000000000e3', '첫 서비스 관리자 링크 다시 보냄', '8a000000-0000-4000-8000-0000000000c0', '설치 명령', now());
-- @end

-- @test 목록 밖 사건 종류는 여전히 거부된다
-- @as mlaa_app
-- @expect fail
INSERT INTO mlaa.outside_event (id, kind, at) VALUES ('8b000000-0000-4000-8000-0000000000e4', '설치', now());
-- @end
