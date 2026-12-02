-- DB 정책 시험(요구 모듈 보완) 01 — 담당 · 공통 기능 영역 · 결재 요청 · 상위 요구 · 긴 글의 변경 요청 값
-- 파일 이름 차례로, 파일 안에서는 위에서 아래로 돈다(앞 단계가 넣은 줄을 뒤 단계가 쓴다).
-- 단계 머리: @test 이름(기대를 보는 시험) · @plan 이름(색인을 타는지) · @do(준비) / @as 접속 계정 / @expect ok|fail / @want 마지막 출력 줄

-- @test 끝 점검: 새 표 둘은 행 단위 격리가 강제되고 정책이 하나씩 있다
-- @as admin
-- @expect ok
-- @want 2|2
SELECT count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity),
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'mlaa' AND p.tablename IN ('assignment', 'record_approval_request') AND p.policyname = 'p_org')
FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
WHERE s.nspname = 'mlaa' AND c.relname IN ('assignment', 'record_approval_request');
-- @end

-- @test 씨앗: 조직 둘 · 계정 · 구성원 · 연결 · 행위 · 프로젝트 셋 · 기록 종류 규칙
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('6a000000-0000-4000-8000-0000000000a1', '조직 a1', '고객 조직', '6a000000-0000-4000-8000-0000000000b1', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('6a000000-0000-4000-8000-0000000000b1', '6a000000-0000-4000-8000-0000000000a1', '작업', 1);
INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('6a000000-0000-4000-8000-0000000000c1', '6a000000-0000-4000-8000-0000000000a1', 'o1@example.test', '소유자', 1);
INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('6a000000-0000-4000-8000-0000000000c3', '6a000000-0000-4000-8000-0000000000a1', 'm1@example.test', '구성원', 1);
INSERT INTO mlaa.account_link (id, org_id, acc_id, mem_id, start) VALUES ('6a000000-0000-4000-8000-0000000000d1', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000b1', '6a000000-0000-4000-8000-0000000000c1', now());
INSERT INTO mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver) VALUES ('6a000000-0000-4000-8000-0000000000a2', '조직 a2', '고객 조직', '6a000000-0000-4000-8000-0000000000b2', 'x', 1, 1);
INSERT INTO mlaa.account (id, org_id, kind, ver) VALUES ('6a000000-0000-4000-8000-0000000000b2', '6a000000-0000-4000-8000-0000000000a2', '작업', 1);
INSERT INTO mlaa.member (id, org_id, email, name, ver) VALUES ('6a000000-0000-4000-8000-0000000000c2', '6a000000-0000-4000-8000-0000000000a2', 'o2@example.test', '소유자', 1);
INSERT INTO mlaa.action (id, agent_ok, mcp_ok, class, name, action_group) VALUES ('P-REQ', false, false, '일반', '요구 쓰기', '기획') ON CONFLICT (id) DO NOTHING;
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('6a000000-0000-4000-8000-0000000000e1', '6a000000-0000-4000-8000-0000000000a1', 'P1', '6a000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('6a000000-0000-4000-8000-0000000000e3', '6a000000-0000-4000-8000-0000000000a1', 'P3', '6a000000-0000-4000-8000-0000000000b1', false, 1);
INSERT INTO mlaa.project (id, org_id, name, creator_id, archived, ver) VALUES ('6a000000-0000-4000-8000-0000000000e2', '6a000000-0000-4000-8000-0000000000a2', 'P2', '6a000000-0000-4000-8000-0000000000b2', false, 1);
INSERT INTO mlaa.record_kind_rule (project_id, kind, org_id, prefix, digits, approvable, canon, action) VALUES ('6a000000-0000-4000-8000-0000000000e1', '요구', '6a000000-0000-4000-8000-0000000000a1', '요', 4, true, '서비스', 'P-REQ');
INSERT INTO mlaa.record_kind_rule (project_id, kind, org_id, prefix, digits, approvable, canon, action) VALUES ('6a000000-0000-4000-8000-0000000000e1', '요구사항 문서', '6a000000-0000-4000-8000-0000000000a1', 'RG', 4, true, '서비스', 'P-REQ');
INSERT INTO mlaa.record_kind_rule (project_id, kind, org_id, prefix, digits, approvable, canon, action) VALUES ('6a000000-0000-4000-8000-0000000000e3', '요구사항 문서', '6a000000-0000-4000-8000-0000000000a1', 'RG', 4, true, '서비스', 'P-REQ');
INSERT INTO mlaa.record_kind_rule (project_id, kind, org_id, prefix, digits, approvable, canon, action) VALUES ('6a000000-0000-4000-8000-0000000000e2', '요구', '6a000000-0000-4000-8000-0000000000a2', '요', 4, true, '서비스', 'P-REQ');
COMMIT;
-- @end

-- @test 씨앗: 조직 1의 요구 셋 · 요구사항 문서 둘(프로젝트 1 · 3), 조직 2의 요구 하나
-- @as admin
-- @expect ok
BEGIN;
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('6a000000-0000-4000-8000-0000000000f1', '6a000000-0000-4000-8000-0000000000a1', '요구', '6a000000-0000-4000-8000-0000000000e1', '요-0001');
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('6a000000-0000-4000-8000-0000000000f1', 1, '6a000000-0000-4000-8000-0000000000a1', false, '하위 요구', '웹', now(), 1, '6a000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('6a000000-0000-4000-8000-0000000000f2', '6a000000-0000-4000-8000-0000000000a1', '요구', '6a000000-0000-4000-8000-0000000000e1', '요-0002');
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000a1', false, '상위 요구', '웹', now(), 1, '6a000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('6a000000-0000-4000-8000-0000000000f3', '6a000000-0000-4000-8000-0000000000a1', '요구', '6a000000-0000-4000-8000-0000000000e1', '요-0003');
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('6a000000-0000-4000-8000-0000000000f3', 1, '6a000000-0000-4000-8000-0000000000a1', false, '다른 요구', '웹', now(), 1, '6a000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('6a000000-0000-4000-8000-0000000000f4', '6a000000-0000-4000-8000-0000000000a1', '요구사항 문서', '6a000000-0000-4000-8000-0000000000e1', 'RG-0001');
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('6a000000-0000-4000-8000-0000000000f4', 1, '6a000000-0000-4000-8000-0000000000a1', false, '공통', '웹', now(), 1, '6a000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('6a000000-0000-4000-8000-0000000000f5', '6a000000-0000-4000-8000-0000000000a1', '요구사항 문서', '6a000000-0000-4000-8000-0000000000e3', 'RG-0001');
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('6a000000-0000-4000-8000-0000000000f5', 1, '6a000000-0000-4000-8000-0000000000a1', false, '공통', '웹', now(), 1, '6a000000-0000-4000-8000-0000000000b1');
INSERT INTO mlaa.record (id, org_id, kind, project_id, no) VALUES ('6a000000-0000-4000-8000-0000000000f9', '6a000000-0000-4000-8000-0000000000a2', '요구', '6a000000-0000-4000-8000-0000000000e2', '요-0001');
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('6a000000-0000-4000-8000-0000000000f9', 1, '6a000000-0000-4000-8000-0000000000a2', false, '남의 요구', '웹', now(), 1, '6a000000-0000-4000-8000-0000000000b2');
COMMIT;
-- @end

-- ---------------------------------------------------------------- 담당
-- @test 담당: 앱 계정이 조직 맥락 안에서 지금 담당을 넣는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.assignment (id, org_id, target_id, member_id) VALUES ('6a000000-0000-4000-8000-000000000101', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', '6a000000-0000-4000-8000-0000000000c1');
COMMIT;
-- @end

-- @test 담당: 한 기록에 지금 담당 둘은 거부(유일 색인)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.assignment (id, org_id, target_id, member_id) VALUES ('6a000000-0000-4000-8000-000000000102', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', '6a000000-0000-4000-8000-0000000000c3');
COMMIT;
-- @end

-- @test 담당: 다른 조직의 기록에는 붙지 않는다(복합 외래 키)
-- @as admin
-- @expect fail
INSERT INTO mlaa.assignment (id, org_id, target_id, member_id) VALUES ('6a000000-0000-4000-8000-000000000103', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f9', '6a000000-0000-4000-8000-0000000000c1');
-- @end

-- @test 담당: 다른 조직의 구성원은 담당이 되지 못한다(복합 외래 키)
-- @as admin
-- @expect fail
INSERT INTO mlaa.assignment (id, org_id, target_id, member_id) VALUES ('6a000000-0000-4000-8000-000000000104', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f2', '6a000000-0000-4000-8000-0000000000c2');
-- @end

-- @test 담당: 앱 계정은 담당 구성원 칸을 고치지 못한다(고칠 수 있는 칸은 끊은 시각 하나)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.assignment SET member_id = '6a000000-0000-4000-8000-0000000000c3' WHERE id = '6a000000-0000-4000-8000-000000000101';
COMMIT;
-- @end

-- @test 담당: 끊고(옛 줄에 끊은 시각) 새 줄을 넣는다 — 한 트랜잭션
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.assignment SET ended_at = now() WHERE id = '6a000000-0000-4000-8000-000000000101';
INSERT INTO mlaa.assignment (id, org_id, target_id, member_id) VALUES ('6a000000-0000-4000-8000-000000000105', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', '6a000000-0000-4000-8000-0000000000c3');
COMMIT;
-- @end

-- @test 담당: 끊은 시각은 다시 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.assignment SET ended_at = now() + interval '1 day' WHERE id = '6a000000-0000-4000-8000-000000000101';
COMMIT;
-- @end

-- @test 담당: 지금 담당 찾기는 유일 색인을 탄다
-- @as admin
-- @expect ok
-- @want 1|1
SELECT count(*), count(*) FILTER (WHERE member_id = '6a000000-0000-4000-8000-0000000000c3') FROM mlaa.assignment WHERE org_id = '6a000000-0000-4000-8000-0000000000a1' AND target_id = '6a000000-0000-4000-8000-0000000000f1' AND ended_at IS NULL;
-- @end

-- ---------------------------------------------------------------- 결재 요청
-- @test 결재 요청: 같은 버전에 요청 둘(추가만)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.record_approval_request (id, org_id, project_id, target_id, target_ver, requester_id, at) VALUES ('6a000000-0000-4000-8000-000000000201', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000e1', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000b1', now());
INSERT INTO mlaa.record_approval_request (id, org_id, project_id, target_id, target_ver, requester_id, at) VALUES ('6a000000-0000-4000-8000-000000000202', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000e1', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000b1', now());
INSERT INTO mlaa.record_approval_request (id, org_id, project_id, target_id, target_ver, requester_id, at) VALUES ('6a000000-0000-4000-8000-000000000203', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000e1', '6a000000-0000-4000-8000-0000000000f3', 1, '6a000000-0000-4000-8000-0000000000b1', now());
COMMIT;
-- @end

-- @test 결재 요청: 대상 기록의 프로젝트와 다른 프로젝트는 거부(트리거)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.record_approval_request (id, org_id, project_id, target_id, target_ver, requester_id, at) VALUES ('6a000000-0000-4000-8000-000000000204', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000e3', '6a000000-0000-4000-8000-0000000000f2', 1, '6a000000-0000-4000-8000-0000000000b1', now());
COMMIT;
-- @end

-- @test 결재 요청: 다른 조직의 기록 버전은 가리키지 못한다(복합 외래 키)
-- @as admin
-- @expect fail
INSERT INTO mlaa.record_approval_request (id, org_id, project_id, target_id, target_ver, requester_id, at) VALUES ('6a000000-0000-4000-8000-000000000205', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000e1', '6a000000-0000-4000-8000-0000000000f9', 1, '6a000000-0000-4000-8000-0000000000b1', now());
-- @end

-- @test 결재 요청: 앱 계정은 고치지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.record_approval_request SET at = now() WHERE id = '6a000000-0000-4000-8000-000000000201';
COMMIT;
-- @end

-- @test 결재 요청: 앱 계정은 지우지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
DELETE FROM mlaa.record_approval_request WHERE id = '6a000000-0000-4000-8000-000000000201';
COMMIT;
-- @end

-- @test 결재 요청: 요청에서 연 도전값은 요청을 가리키고, 넣은 뒤 바꾸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.approval_challenge (id, org_id, target_kind, target_id, target_ver, issued_at, requester_id, scope, request_id) VALUES (decode('6a00000000000000000000000000c001', 'hex'), '6a000000-0000-4000-8000-0000000000a1', '요구', '6a000000-0000-4000-8000-0000000000f2', 1, now(), '6a000000-0000-4000-8000-0000000000b1', '6a000000-0000-4000-8000-0000000000e1', '6a000000-0000-4000-8000-000000000201');
UPDATE mlaa.approval_challenge SET request_id = '6a000000-0000-4000-8000-000000000202' WHERE id = decode('6a00000000000000000000000000c001', 'hex');
COMMIT;
-- @end

-- @test 결재 요청: 도전값 넣기와 쓴 시각 적기는 된다(요청 칸은 그대로)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.approval_challenge (id, org_id, target_kind, target_id, target_ver, issued_at, requester_id, scope, request_id) VALUES (decode('6a00000000000000000000000000c001', 'hex'), '6a000000-0000-4000-8000-0000000000a1', '요구', '6a000000-0000-4000-8000-0000000000f2', 1, now(), '6a000000-0000-4000-8000-0000000000b1', '6a000000-0000-4000-8000-0000000000e1', '6a000000-0000-4000-8000-000000000201');
UPDATE mlaa.approval_challenge SET used_at = now() WHERE id = decode('6a00000000000000000000000000c001', 'hex');
COMMIT;
-- @end

-- @test 결재 요청 상태 계산: 승인 전에는 셋 다 열림
-- @as mlaa_app
-- @expect ok
-- @want 3|0|0
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
SELECT count(*) FILTER (WHERE s = '열림'), count(*) FILTER (WHERE s = '닫힘'), count(*) FILTER (WHERE s = '낡음') FROM (
  SELECT CASE WHEN rv.approval_id IS NOT NULL OR (cp.approval_id IS NOT NULL AND cp.apply_kind = '승인본 변경') THEN '닫힘'
              WHEN q.target_ver < (SELECT max(v.ver) FROM mlaa.record_version v WHERE v.rec_id = q.target_id) THEN '낡음'
              ELSE '열림' END AS s
  FROM mlaa.record_approval_request q
  JOIN mlaa.record_version rv ON rv.org_id = q.org_id AND rv.rec_id = q.target_id AND rv.ver = q.target_ver
  LEFT JOIN mlaa.change_request cp ON cp.id = rv.proposal_id) t;
COMMIT;
-- @end

-- @do 바로 승인: 요구 2 버전 1에 승인 기록을 적고, 요구 3은 새 버전 2를 낸다
-- @as admin
BEGIN;
INSERT INTO mlaa.approval_challenge (id, org_id, target_kind, target_id, target_ver, issued_at, requester_id, scope) VALUES (decode('6a00000000000000000000000000c002', 'hex'), '6a000000-0000-4000-8000-0000000000a1', '요구', '6a000000-0000-4000-8000-0000000000f2', 1, now(), '6a000000-0000-4000-8000-0000000000b1', '6a000000-0000-4000-8000-0000000000e1');
INSERT INTO mlaa.approval (id, org_id, challenge, link_id, method, screen_ver, self, action_id, basis_kind, at) VALUES ('6a000000-0000-4000-8000-000000000301', '6a000000-0000-4000-8000-0000000000a1', decode('6a00000000000000000000000000c002', 'hex'), '6a000000-0000-4000-8000-0000000000d1', '패스키(같은 패스키 재확인)', 1, false, 'P-REQ', '할당', now());
UPDATE mlaa.record_version SET approval_id = '6a000000-0000-4000-8000-000000000301' WHERE rec_id = '6a000000-0000-4000-8000-0000000000f2' AND ver = 1;
INSERT INTO mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id) VALUES ('6a000000-0000-4000-8000-0000000000f3', 2, '6a000000-0000-4000-8000-0000000000a1', false, '다른 요구 고침', '웹', now(), 1, '6a000000-0000-4000-8000-0000000000b1');
COMMIT;
-- @end

-- @test 결재 요청 상태 계산: 같은 버전의 요청 둘이 함께 닫히고, 대상이 새 버전이 된 요청은 낡음
-- @as mlaa_app
-- @expect ok
-- @want 0|2|1
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
SELECT count(*) FILTER (WHERE s = '열림'), count(*) FILTER (WHERE s = '닫힘'), count(*) FILTER (WHERE s = '낡음') FROM (
  SELECT CASE WHEN rv.approval_id IS NOT NULL OR (cp.approval_id IS NOT NULL AND cp.apply_kind = '승인본 변경') THEN '닫힘'
              WHEN q.target_ver < (SELECT max(v.ver) FROM mlaa.record_version v WHERE v.rec_id = q.target_id) THEN '낡음'
              ELSE '열림' END AS s
  FROM mlaa.record_approval_request q
  JOIN mlaa.record_version rv ON rv.org_id = q.org_id AND rv.rec_id = q.target_id AND rv.ver = q.target_ver
  LEFT JOIN mlaa.change_request cp ON cp.id = rv.proposal_id) t;
COMMIT;
-- @end

-- ---------------------------------------------------------------- 공통 기능 영역
-- @test 공통 영역: 다른 프로젝트의 요구사항 문서는 공통 영역이 되지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.project SET common_area_id = '6a000000-0000-4000-8000-0000000000f5' WHERE id = '6a000000-0000-4000-8000-0000000000e1';
COMMIT;
-- @end

-- @test 공통 영역: 요구사항 문서가 아닌 기록은 공통 영역이 되지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.project SET common_area_id = '6a000000-0000-4000-8000-0000000000f1' WHERE id = '6a000000-0000-4000-8000-0000000000e1';
COMMIT;
-- @end

-- @test 공통 영역: 같은 프로젝트의 요구사항 문서를 적는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.project SET common_area_id = '6a000000-0000-4000-8000-0000000000f4' WHERE id = '6a000000-0000-4000-8000-0000000000e1';
UPDATE mlaa.project SET common_area_id = '6a000000-0000-4000-8000-0000000000f5' WHERE id = '6a000000-0000-4000-8000-0000000000e3';
COMMIT;
-- @end

-- @test 공통 영역: 한 번 적으면 바꾸지 못한다
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.project SET common_area_id = NULL WHERE id = '6a000000-0000-4000-8000-0000000000e1';
COMMIT;
-- @end

-- @test 공통 영역: 프로젝트의 다른 칸 고치기는 막지 않는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.project SET name = 'P1 고침', ver = ver + 1 WHERE id = '6a000000-0000-4000-8000-0000000000e1';
COMMIT;
-- @end

-- ---------------------------------------------------------------- 상위 요구
-- @test 상위: 출발 버전이 빈 상위 링크는 거부(모양 CHECK)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000401', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', '6a000000-0000-4000-8000-0000000000f2', 1, '상위');
COMMIT;
-- @end

-- @test 상위: 줄을 고른 상위 링크는 거부(모양 CHECK)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind, to_item) VALUES ('6a000000-0000-4000-8000-000000000402', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', 1, '6a000000-0000-4000-8000-0000000000f2', 1, '상위', '1');
COMMIT;
-- @end

-- @test 상위: 자기 자신은 상위가 되지 못한다(모양 CHECK)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000403', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', 1, '6a000000-0000-4000-8000-0000000000f1', 1, '상위');
COMMIT;
-- @end

-- @test 상위: 하위 → 상위 링크 하나를 잇는다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000404', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', 1, '6a000000-0000-4000-8000-0000000000f2', 1, '상위');
COMMIT;
-- @end

-- @test 상위: 한 기록에 지금 상위 둘은 거부(유일 색인)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000405', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', 1, '6a000000-0000-4000-8000-0000000000f3', 1, '상위');
COMMIT;
-- @end

-- @test 상위: 옛 상위를 끊고 새 상위를 잇는 것은 된다(한 트랜잭션)
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
UPDATE mlaa.trace_link SET ended_at = now() WHERE id = '6a000000-0000-4000-8000-000000000404';
INSERT INTO mlaa.trace_link (id, org_id, from_id, from_ver, to_id, to_ver, kind) VALUES ('6a000000-0000-4000-8000-000000000406', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f1', 1, '6a000000-0000-4000-8000-0000000000f3', 2, '상위');
COMMIT;
-- @end

-- @test 상위: 재확인 대상의 경유 종류에 상위를 적을 수 있다
-- @as mlaa_app
-- @expect ok
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.recheck_target (id, org_id, cause_rec_id, cause_ver, target_id, target_ver, via_kind) VALUES ('6a000000-0000-4000-8000-000000000501', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f3', 2, '6a000000-0000-4000-8000-0000000000f1', 1, '상위');
COMMIT;
-- @end

-- ---------------------------------------------------------------- 긴 글의 변경 요청 값
-- @test 긴 글: 새 값 4001 · 20000 · 240002자가 들어간다(상한은 서버가 칸마다 본다)
-- @as mlaa_app
-- @expect ok
-- @want 3
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
INSERT INTO mlaa.change_request (id, org_id, acc_id, origin, at, project_id) VALUES ('6a000000-0000-4000-8000-000000000601', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000b1', '웹', now(), '6a000000-0000-4000-8000-0000000000e1');
INSERT INTO mlaa.change_request_field (cp_id, target_id, field, org_id, new_value) VALUES ('6a000000-0000-4000-8000-000000000601', '6a000000-0000-4000-8000-0000000000f1', 'description', '6a000000-0000-4000-8000-0000000000a1', '"' || repeat('가', 3999) || '"');
INSERT INTO mlaa.change_request_field (cp_id, target_id, field, org_id, new_value) VALUES ('6a000000-0000-4000-8000-000000000601', '6a000000-0000-4000-8000-0000000000f2', 'description', '6a000000-0000-4000-8000-0000000000a1', '"' || repeat('가', 19998) || '"');
INSERT INTO mlaa.change_request_field (cp_id, target_id, field, org_id, new_value) VALUES ('6a000000-0000-4000-8000-000000000601', '6a000000-0000-4000-8000-0000000000f3', 'description', '6a000000-0000-4000-8000-0000000000a1', '"' || repeat('\u0000', 40000) || '"');
SELECT count(*) FROM mlaa.change_request_field WHERE cp_id = '6a000000-0000-4000-8000-000000000601' AND char_length(new_value) IN (4001, 20000, 240002);
COMMIT;
-- @end

-- ---------------------------------------------------------------- 격리
-- @test 격리: 조직 맥락이 없으면 새 표 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0|0
SELECT (SELECT count(*) FROM mlaa.assignment), (SELECT count(*) FROM mlaa.record_approval_request);
-- @end

-- @test 격리: 다른 조직 맥락에서는 새 표 줄이 보이지 않는다
-- @as mlaa_app
-- @expect ok
-- @want 0|0
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a2';
SELECT (SELECT count(*) FROM mlaa.assignment), (SELECT count(*) FROM mlaa.record_approval_request);
COMMIT;
-- @end

-- @test 격리: 다른 조직 맥락에서 조직 1의 줄로 담당을 넣지 못한다(정책)
-- @as mlaa_app
-- @expect fail
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a2';
INSERT INTO mlaa.assignment (id, org_id, target_id, member_id) VALUES ('6a000000-0000-4000-8000-000000000106', '6a000000-0000-4000-8000-0000000000a1', '6a000000-0000-4000-8000-0000000000f2', '6a000000-0000-4000-8000-0000000000c1');
COMMIT;
-- @end

-- @test 격리: 조직 1 맥락에서는 조직 1의 줄만 보인다
-- @as mlaa_app
-- @expect ok
-- @want 2|3
BEGIN;
SET LOCAL app.org_id = '6a000000-0000-4000-8000-0000000000a1';
SELECT (SELECT count(*) FROM mlaa.assignment), (SELECT count(*) FROM mlaa.record_approval_request);
COMMIT;
-- @end
