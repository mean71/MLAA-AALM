-- DB 정책 시험(요구 모듈 보완) 02 — 요청 기록의 결과 요지 · 사람이 이은 추적 링크의 겹침 막기
-- 01의 씨앗(조직 둘 · 요구 셋)을 쓴다.
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- ---------------------------------------------------------------- 요청 기록
-- @test 요청 기록: 끝남 줄은 연산 · 지문 · 상태 코드 · 결과 · 남긴 시각이 모두 있어야 한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.request_log (subject, id, org_id, state, result, digest, status, done_at) VALUES ('6a000000-0000-4000-8000-0000000000b1', 'k-1', '6a000000-0000-4000-8000-0000000000a1', '끝남', '{"id":"x"}', sha256('a'), 201, now());
COMMIT;
-- @end

-- @test 요청 기록: 지문은 32바이트
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.request_log (subject, id, org_id, state, result, op, digest, status, done_at) VALUES ('6a000000-0000-4000-8000-0000000000b1', 'k-1', '6a000000-0000-4000-8000-0000000000a1', '끝남', '{"id":"x"}', 'createRecord', decode('00', 'hex'), 201, now());
COMMIT;
-- @end

-- @test 요청 기록: 상태 코드는 성공(2xx)만
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.request_log (subject, id, org_id, state, result, op, digest, status, done_at) VALUES ('6a000000-0000-4000-8000-0000000000b1', 'k-1', '6a000000-0000-4000-8000-0000000000a1', '끝남', '{"id":"x"}', 'createRecord', sha256('a'), 422, now());
COMMIT;
-- @end

-- @test 요청 기록: 결과 요지는 500자를 넘어도 들어간다(옛 500자 상한 없앰)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.request_log (subject, id, org_id, state, result, op, digest, status, done_at) VALUES ('6a000000-0000-4000-8000-0000000000b1', 'k-1', '6a000000-0000-4000-8000-0000000000a1', '끝남', '{"results":"' || repeat('x', 600) || '"}', 'createRecord', sha256('a'), 201, now());
COMMIT;
-- @end

-- @test 요청 기록: 같은 주체 × 같은 요청 ID는 한 줄
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.request_log (subject, id, org_id, state, result, op, digest, status, done_at) VALUES ('6a000000-0000-4000-8000-0000000000b1', 'k-1', '6a000000-0000-4000-8000-0000000000a1', '끝남', '{"id":"y"}', 'createRecord', sha256('b'), 201, now());
COMMIT;
-- @end

-- @test 요청 기록: 앱 계정은 고치지 못한다(넣기 · 읽기만)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.request_log SET status = 200 WHERE id = 'k-1';
COMMIT;
-- @end

-- @test 요청 기록: 일괄 처리용 계정은 읽지 못한다
-- @as mlaa_maintenance
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
SELECT count(*) FROM mlaa.request_log;
COMMIT;
-- @end

-- @test 요청 기록: 다른 조직 맥락에서는 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a2';
SELECT count(*) FROM mlaa.request_log;
COMMIT;
-- @end

-- ---------------------------------------------------------------- 사람이 이은 추적 링크의 겹침
-- @test 겹침: 같은 출발 · 상대 · 종류의 살아 있는 사람 링크 하나를 잇는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000701', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000f3', 1, '관련');
COMMIT;
-- @end

-- @test 겹침: 같은 묶음의 둘째 링크는 상대 버전이 달라도 거부(유일 색인)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000702', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000f3', 2, '관련');
COMMIT;
-- @end

-- @test 겹침: 종류가 다르거나 끊은 뒤에는 된다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000703', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000f3', 2, '근거');
UPDATE mlaa.trace_link SET ended_at = now() WHERE id = '6a000000-0000-4000-8000-000000000701';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000704', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000f3', 2, '관련');
COMMIT;
-- @end

-- @test 겹침: 출발 칸을 고른 칸 참조 링크는 묶음 밖(같은 상대 · 종류여도 된다)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind, from_field) VALUES ('6a000000-0000-4000-8000-000000000705', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000f3', 2, '관련', 'req.driver');
COMMIT;
-- @end
