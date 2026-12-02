-- DB 정책 시험(가입 문 바꾸기 · 마지막 바꿈 읽기 함수) 01 — 운영 조직 고정 ID = 00000000-0000-7000-8000-0000000000f0
-- 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다). 서비스 관리자 역할(제품 기본) = 00000000-0000-7000-8000-0000000000a8
-- 단계 머리: @test 이름 · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 함수 둘 — 정의자 권한 · 검색 경로 고정 · 모두에게 준 실행 권한 없음 · 앱 역할만 실행(일괄 처리 계정은 못 함)
-- @as admin
-- @expect ok
-- @want 2
SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'mlaa' AND p.proname IN ('service_control_change', 'service_control_history')
  AND p.prosecdef
  AND p.proconfig::text LIKE '%search_path=mlaa%'
  AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) x WHERE x.grantee = 0)
  AND has_function_privilege('mlaa_app', p.oid, 'EXECUTE')
  AND NOT has_function_privilege('mlaa_maintenance', p.oid, 'EXECUTE');
-- @end

-- @do 씨앗: 운영 조직 · 고객 조직 · 서비스 관리자 계정 둘(할당 있음 · 회수됨) · 고객 조직 소유자 계정 · 연결 · 할당 · DB 환경 표지 (참조 검사는 끄고 넣는다)
-- @as admin
SET session_replication_role = replica;
INSERT INTO mlaa.env_marker (env, account_id) VALUES ('local', 'local') ON CONFLICT (one) DO NOTHING;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('00000000-0000-7000-8000-0000000000f0', '운영', '운영 조직', '1d000000-0000-4000-8000-0000000000b0', 'Asia/Seoul', 1, 1);
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('1d000000-0000-4000-8000-0000000000a1', '고객', '고객 조직', '1d000000-0000-4000-8000-0000000000b1', 'Asia/Seoul', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES
  ('1d000000-0000-4000-8000-0000000000c0', '00000000-0000-7000-8000-0000000000f0', '서비스 관리자', 1),
  ('1d000000-0000-4000-8000-0000000000c1', '00000000-0000-7000-8000-0000000000f0', '서비스 관리자', 1),
  ('1d000000-0000-4000-8000-0000000000b1', '1d000000-0000-4000-8000-0000000000a1', '소유자', 1);
INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES
  ('1d000000-0000-4000-8000-0000000000d0', '00000000-0000-7000-8000-0000000000f0', 'ops@example.test', '운영 담당', 1),
  ('1d000000-0000-4000-8000-0000000000d1', '00000000-0000-7000-8000-0000000000f0', 'ops2@example.test', '운영 둘', 1),
  ('1d000000-0000-4000-8000-0000000000d2', '1d000000-0000-4000-8000-0000000000a1', 'owner@example.test', '고객 주인', 1);
INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES
  ('1d000000-0000-4000-8000-0000000000e0', '00000000-0000-7000-8000-0000000000f0', '1d000000-0000-4000-8000-0000000000c0', '1d000000-0000-4000-8000-0000000000d0', now()),
  ('1d000000-0000-4000-8000-0000000000e1', '00000000-0000-7000-8000-0000000000f0', '1d000000-0000-4000-8000-0000000000c1', '1d000000-0000-4000-8000-0000000000d1', now()),
  ('1d000000-0000-4000-8000-0000000000e2', '1d000000-0000-4000-8000-0000000000a1', '1d000000-0000-4000-8000-0000000000b1', '1d000000-0000-4000-8000-0000000000d2', now());
INSERT INTO mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at, same_person, role_class, subject_kind) VALUES
  ('1d000000-0000-4000-8000-0000000000f1', '1d000000-0000-4000-8000-0000000000c0', '00000000-0000-7000-8000-0000000000a8', 1, '서비스', '00000000-0000-7000-8000-0000000000f0', '명시 할당', now(), false, '서비스', '서비스 관리자'),
  ('1d000000-0000-4000-8000-0000000000f2', '1d000000-0000-4000-8000-0000000000c1', '00000000-0000-7000-8000-0000000000a8', 1, '서비스', '00000000-0000-7000-8000-0000000000f0', '명시 할당', now(), false, '서비스', '서비스 관리자'),
  ('1d000000-0000-4000-8000-0000000000f3', '1d000000-0000-4000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000a1', 1, '조직', '1d000000-0000-4000-8000-0000000000a1', '가입', now(), false, '주인', '소유자');
INSERT INTO mlaa.role_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at) VALUES
  ('1d000000-0000-4000-8000-0000000000f2', '00000000-0000-7000-8000-0000000000f0', '1d000000-0000-4000-8000-0000000000c0', '1d000000-0000-4000-8000-0000000000f1', 1, now());
-- @end

-- @test 올리는 바꿈(닫힘 → 초대만)에 승인이 없으면 거부된다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '가입 문', '닫힘', '초대만', '시험', NULL, NULL, NULL);
-- @end

-- @test 승인이 있으면 사건 한 줄과 지금 값이 한 처리로 바뀐다
-- @as mlaa_app
-- @expect ok
-- @want 초대만
SELECT o_approval_event_id IS NULL FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '가입 문', '닫힘', '초대만', '시험 열기', '1d000000-0000-4000-8000-0000000000aa', NULL, NULL);
SELECT ctrl_value FROM mlaa.service_control_current WHERE ctrl = '가입 문';
-- @end

-- @test 지금 값은 그 제어의 마지막 사건 값이고, 사건에 처리자 · 이전 값 · 근거 할당이 남는다
-- @as admin
-- @expect ok
-- @want 1|닫힘|t
SELECT count(*), max(e.ctrl_prev), bool_and(e.basis LIKE '할당=1d000000-0000-4000-8000-0000000000f1;%')
FROM mlaa.service_control_current c JOIN mlaa.outside_event e ON e.id = c.changed_event_id
WHERE c.ctrl = '가입 문' AND e.op_id = '1d000000-0000-4000-8000-0000000000c0' AND e.ctrl_value = '초대만';
-- @end

-- @test 낮추는 바꿈(초대만 → 닫힘)은 승인 없이 된다
-- @as mlaa_app
-- @expect ok
-- @want 닫힘
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '가입 문', '초대만', '닫힘', '시험 닫기', NULL, NULL, NULL);
SELECT ctrl_value FROM mlaa.service_control_current WHERE ctrl = '가입 문';
-- @end

-- @test 화면이 본 값이 지금 값과 다르면(그 사이 다른 바꿈) 거부된다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '가입 문', '초대만', '열림', '늦은 화면', '1d000000-0000-4000-8000-0000000000aa', 'v1', '[{"gate":"legal","result":"통과"}]');
-- @end

-- @test 상한 내리기는 승인 없이, 올리기는 승인이 있어야 된다
-- @as mlaa_app
-- @expect ok
-- @want 15|30
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '하루 가입 상한', '20', '15', '내림', NULL, NULL, NULL);
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '인증번호 하루 상한', '100', '30', '내림', NULL, NULL, NULL);
SELECT (SELECT ctrl_value FROM mlaa.service_control_current WHERE ctrl = '하루 가입 상한'),
       (SELECT ctrl_value FROM mlaa.service_control_current WHERE ctrl = '인증번호 하루 상한');
-- @end

-- @test 상한 올리기에 승인이 없으면 거부된다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '인증번호 하루 상한', '30', '500', '올림', NULL, NULL, NULL);
-- @end

-- @test 0보다 작은 상한은 거부된다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '하루 가입 상한', '15', '-1', '틀림', NULL, NULL, NULL);
-- @end

-- @test 빈 사유는 거부된다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '하루 가입 상한', '15', '10', '  ', NULL, NULL, NULL);
-- @end

-- @test 이 함수가 맡지 않는 제어(신규 초대)는 거부된다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '신규 초대', '허용', '중지', '틀림', NULL, NULL, NULL);
-- @end

-- @test 열림은 관문 목록 없이는 거부된다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '가입 문', '닫힘', '열림', '공개', '1d000000-0000-4000-8000-0000000000aa', 'v1', NULL);
-- @end

-- @test 열림은 같은 처리로 공개 승인 기록(환경 = DB 환경 표지 · 배포 버전 · 관문 결과 요약 · 관문 줄)을 남긴다
-- @as mlaa_app
-- @expect ok
-- @want 열림|1
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c0', '가입 문', '닫힘', '열림', '공개 시범',
  '1d000000-0000-4000-8000-0000000000aa', 'v1.2.3',
  '[{"gate":"legal","result":"통과"},{"gate":"abuse","result":"줄임","done":"상한","risk":"동시 요청","owner":"담당","review_on":"2027-01-18"},{"gate":"perf","result":"해당 없음"}]');
SELECT (SELECT ctrl_value FROM mlaa.service_control_current WHERE ctrl = '가입 문'),
       (SELECT count(*) FROM mlaa.service_control_history('1d000000-0000-4000-8000-0000000000c0', 20) h
        WHERE h.kind = '공개 승인' AND h.env = 'local' AND h.deploy_ver = 'v1.2.3'
          AND h.gate_ref = '통과 1 · 줄임 1 · 해당 없음 1' AND h.gates LIKE '%"review_on"%');
-- @end

-- @test 공개 승인 기록과 운영 제어 바꿈은 같은 시각 · 같은 처리자다
-- @as admin
-- @expect ok
-- @want 1
SELECT count(*) FROM mlaa.outside_event a JOIN mlaa.outside_event c ON c.at = a.at AND c.op_id = a.op_id
WHERE a.kind = '공개 승인' AND c.kind = '운영 제어 바꿈' AND c.ctrl_value = '열림';
-- @end

-- @test 마지막 바꿈 읽기: 운영 제어 바꿈은 최근 n줄, 공개 승인은 마지막 한 줄
-- @as mlaa_app
-- @expect ok
-- @want 2|1
SELECT count(*) FILTER (WHERE kind = '운영 제어 바꿈'), count(*) FILTER (WHERE kind = '공개 승인')
FROM mlaa.service_control_history('1d000000-0000-4000-8000-0000000000c0', 2);
-- @end

-- @test 할당을 회수한 서비스 관리자 계정은 바꾸지 못한다(함수 안 다시 확인)
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000c1', '하루 가입 상한', '15', '10', '내림', NULL, NULL, NULL);
-- @end

-- @test 할당을 회수한 서비스 관리자 계정은 마지막 바꿈도 읽지 못한다
-- @as mlaa_app
-- @expect fail
SELECT count(*) FROM mlaa.service_control_history('1d000000-0000-4000-8000-0000000000c1', 20);
-- @end

-- @test 고객 조직의 소유자 계정은 바꾸지 못한다(주인 역할이어도)
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000b1', '하루 가입 상한', '15', '10', '내림', NULL, NULL, NULL);
-- @end

-- @test 고객 조직의 소유자 계정은 마지막 바꿈을 읽지 못한다
-- @as mlaa_app
-- @expect fail
SELECT count(*) FROM mlaa.service_control_history('1d000000-0000-4000-8000-0000000000b1', 20);
-- @end

-- @test 조직 범위로 서비스 관리 행위를 담은 할당이 손으로 들어가 있어도 함수는 서비스 범위 할당만 본다
-- @as admin
-- @expect ok
SET session_replication_role = replica;
INSERT INTO mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
VALUES ('00000000-0000-7000-8000-0000000000a1', 1, 'P-OP-SERVICE-CONTROL', NULL, '서비스', '주인', '서비스')
ON CONFLICT DO NOTHING;
-- @end

-- @test 그래도 고객 조직 소유자 계정은 바꾸지 못한다
-- @as mlaa_app
-- @expect fail
SELECT * FROM mlaa.service_control_change('1d000000-0000-4000-8000-0000000000b1', '하루 가입 상한', '15', '10', '내림', NULL, NULL, NULL);
-- @end

-- @do 손으로 넣은 줄을 거둔다
-- @as admin
SET session_replication_role = replica;
DELETE FROM mlaa.role_allowed_action WHERE role_id = '00000000-0000-7000-8000-0000000000a1' AND action_id = 'P-OP-SERVICE-CONTROL';
-- @end

-- @test 앱 계정은 지금 값을 직접 고치지 못한다(읽기만)
-- @as mlaa_app
-- @expect fail
UPDATE mlaa.service_control_current SET ctrl_value = '열림' WHERE ctrl = '가입 문';
-- @end

-- @test 앱 계정은 조직 밖 사건을 직접 읽지 못한다(넣기만)
-- @as mlaa_app
-- @expect fail
SELECT count(*) FROM mlaa.outside_event;
-- @end

-- @test 앱 계정이 함수의 범위 표지를 직접 걸어도 운영 조직 줄은 0
-- @as mlaa_app
-- @expect ok
-- @want 0|0
SET app.scope = 'service-control';
SELECT (SELECT count(*) FROM mlaa.account), (SELECT count(*) FROM mlaa.role_grant);
-- @end

-- @test 함수는 부른 쪽 트랜잭션의 범위 표지를 그대로 돌려 둔다
-- @as mlaa_app
-- @expect ok
-- @want auth
BEGIN;
SET LOCAL app.scope = 'auth';
SELECT count(*) FROM mlaa.service_control_history('1d000000-0000-4000-8000-0000000000c0', 1);
SELECT current_setting('app.scope');
COMMIT;
-- @end

-- @test 표 주인도 함수 밖에서는 운영 조직의 계정 줄을 못 본다
-- @as mlaa_migrator
-- @expect ok
-- @want 0
SELECT count(*) FROM mlaa.account;
-- @end
