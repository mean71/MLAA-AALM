-- 논리 설계에 새로 올린 엔티티 「결재 요청」과 자료 항목 12개의 번호를 칸 주석에 단다 — 구조 · 제약 · 값은 바꾸지 않는다.
-- 이 칸들은 DB에 먼저 생기고 논리 설계에는 글로만 있거나 빠져 있었다. 설계에 올린 뒤 그 번호를 주석에 잇는다(글은 그대로, 번호만 더함).
-- 앞 변경 파일은 이미 적용된 DB가 있을 수 있어 고치지 않는다. 한 파일 = 한 트랜잭션.
SET search_path = mlaa, public;

COMMENT ON COLUMN mlaa.record_approval_request.id IS '결재 요청 ID [DI-1461]';
COMMENT ON COLUMN mlaa.record_approval_request.project_id IS '요청의 프로젝트 [DI-1462] — 대상 기록의 프로젝트(넣을 때 대조)';
COMMENT ON COLUMN mlaa.record_approval_request.target_id IS '승인받을 기록 [DI-1463]';
COMMENT ON COLUMN mlaa.record_approval_request.target_ver IS '승인받을 버전 [DI-1464]';
COMMENT ON COLUMN mlaa.record_approval_request.requester_id IS '요청한 계정 [DI-1465](서버가 인증 결과로 적음)';
COMMENT ON COLUMN mlaa.record_approval_request.at IS '요청 시각 [DI-1466]';
COMMENT ON COLUMN mlaa.approval_challenge.request_id IS '이 도전값을 연 결재 요청 [DI-1467](요청 없이 바로 승인하면 빔)';
COMMENT ON COLUMN mlaa.account.user_handle IS '패스키 사용자 핸들 [DI-1468] — 계정마다 임의 32바이트(계정 ID와 다른 값). 만들 때 정해지고 바뀌지 않는다. 개인정보를 담지 않는다';
COMMENT ON COLUMN mlaa.authenticator.sign_count IS '서명 횟수 [DI-1469] — 로그인마다 기기가 보낸 값으로 고쳐 쓴다. 보낸 값이 저장된 값보다 크지 않으면(둘 다 0인 경우는 빼고) 복제 의심';
COMMENT ON COLUMN mlaa.legal_notice_version.adverse IS '고지 문서 불리한 변경 [DI-1470] — 게시할 때 고름, 가입자가 있으면 안내 기간 30일(아니면 7일)';
COMMENT ON COLUMN mlaa.project.common_area_id IS '공통 기능 영역 [DI-1471] — 프로젝트를 만들 때 함께 만든 요구사항 문서(폐기하지 못함). 이 칸이 생기기 전에 만든 프로젝트는 연결할 때까지 빔';
COMMENT ON COLUMN mlaa.request_log.op IS '처음 요청의 연산 ID [DI-1472]';
