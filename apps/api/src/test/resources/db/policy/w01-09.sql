-- DB 정책 시험 09 — 조회의 실행 계획 — 색인을 타는가(자료가 적어 순차 읽기를 꺼 두고 봄)
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @plan 실행 계획 — Q-0023-01 기록 목록(프로젝트 · 종류 · 휴지통 빼고)
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT r.id, r.no FROM mlaa.record r WHERE r.org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc' AND r.project_id = '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b' AND r.kind = '요구' AND r.trashed_at IS NULL;
-- @end

-- @plan 실행 계획 — 권한 판정의 유효 할당(계정)
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT * FROM mlaa.v_effective_grant WHERE org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc' AND subject_id = '80577fbf-bd55-4b35-87c2-bfb5443a47b4';
-- @end

-- @plan 실행 계획 — Q-0019-25 세션 확인(토큰 해시)
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT id FROM mlaa.login_session WHERE token = decode(repeat('00', 32), 'hex');
-- @end

-- @plan 실행 계획 — Q-0019-17 사용자 상세의 팀 소속
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT * FROM mlaa.team_membership WHERE org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc' AND mem_id = '248fb05e-77dd-4f70-a317-b158030fd023';
-- @end

-- @plan 실행 계획 — Q-0023-05 이 기록의 추적 링크
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT * FROM mlaa.trace_link WHERE org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc' AND from_id = '9f712833-869e-4c74-aa84-ee07be9a0d04' AND ended_at IS NULL;
-- @end

-- @plan 실행 계획 — Q-0019-09 감사 로그(최근 순)
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT * FROM mlaa.audit_log WHERE org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc' ORDER BY at DESC LIMIT 50;
-- @end

-- @plan 실행 계획 — Q-0047-02 열린 재확인 대상
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT * FROM mlaa.recheck_target WHERE org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc' AND target_id = 'c88ff328-3771-4b8b-b329-71b78658f9a0' AND at IS NULL;
-- @end

-- @plan 실행 계획 — Q-0023-07 프로젝트의 변경 요청
-- @as admin
SET enable_seqscan = off;
EXPLAIN SELECT * FROM mlaa.change_request WHERE org_id = 'a423f58e-77b8-438a-b572-6d278f7b17cc' AND project_id = '726d5ba7-c7d6-4dfe-a909-cb1394fa3a2b' ORDER BY at DESC LIMIT 50;
-- @end
