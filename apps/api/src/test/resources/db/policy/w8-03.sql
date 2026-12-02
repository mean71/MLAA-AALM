-- DB 정책 시험(인증번호 서비스 전체 하루 상한) 03 — 운영 제어 값 하나 · 조직 밖 사건 종류 하나를 넓혔다
-- 단계 머리: @test 이름 · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 사건 종류 · 운영 제어 두 검사에 새 값이 있고 기본값(100)이 지금 값이다
-- @as admin
-- @expect ok
-- @want t|t|t|100
SELECT pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'outside_event_kind_check')) LIKE '%인증번호 상한 닿음%',
       pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'outside_event_ctrl_check')) LIKE '%인증번호 하루 상한%',
       pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'service_control_current_ctrl_check')) LIKE '%인증번호 하루 상한%',
       (SELECT ctrl_value FROM mlaa.service_control_current WHERE ctrl = '인증번호 하루 상한');
-- @end

-- @test 앱 계정은 상한 닿음 사건을 넣고 그 수를 함수로 센다
-- @as mlaa_app
-- @expect ok
-- @want 1
INSERT INTO mlaa.outside_event (id, kind, action_id, at)
VALUES ('8a000000-0000-4000-8000-0000000003a1', '인증번호 상한 닿음', 'P-PREAUTH-CONTACT', clock_timestamp());
SELECT mlaa.outside_event_count('인증번호 상한 닿음', clock_timestamp() - interval '1 minute');
-- @end

-- @test 앱 계정은 운영 제어의 지금 값을 바꾸지 못한다(읽기만)
-- @as mlaa_app
-- @expect fail
UPDATE mlaa.service_control_current SET ctrl_value = '100000' WHERE ctrl = '인증번호 하루 상한';
-- @end

-- @test 값 목록 밖의 운영 제어는 거부된다
-- @as admin
-- @expect fail
INSERT INTO mlaa.outside_event (id, kind, at, ctrl, ctrl_value)
VALUES ('8a000000-0000-4000-8000-0000000003a2', '운영 제어 바꿈', clock_timestamp(), '인증번호 상한', '1');
-- @end
