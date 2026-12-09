-- 제품 기준 자료 — 행위 목록 · 제품 기본 역할(허용 행위 · 줄 수 있는 행위) · 고지 문서 첫 판 · 운영 제어 기본값.
-- 생성 파일 — 손으로 고치지 않는다. 원천: 권한 표(행위 61 · 역할 8) · 화면용 역할 · 행위 추림(묶음 · 줄 수 있음) · 행위 표시 자료(이름 · 한 줄 풀이 · 차례).
-- 거둔 기본 역할: 「프로젝트 등록」 — 프로젝트 만들기는 역할이 아니라 역할 안의 세부 권한이다. 이미 적용된 DB에서는 보관한다.
-- 고지 문서 첫 판은 자리만 잡는 글이다 — 공개 전에 서비스 관리자가 실제 문안으로 새 판을 게시한다.
-- 규칙
--   - 반복 변경 파일: 내용이 바뀌면 다시 돈다. 모든 넣기는 ON CONFLICT DO NOTHING — 운영에서 바꾼 값(가입 문 · 상한 · 새 고지 판)을 덮지 않는다.
--   - 행위의 표시 칸(이름 · 묶음 · 한 줄 풀이 · 차례)만은 덮어쓴다 — 판정에 쓰지 않는 화면 글이라서다.
--   - 행위의 「직접 켤 수 있음」도 덮어쓴다 — 조직이 고치지 못하는 제품 값이고, 넓히는 것이 값 변경 하나로 끝나야 해서다.
--   - 끝의 대조: 이미 있는 기준 자료가 이 파일과 다르면 멈추고 되돌린다(조용히 넘어가지 않음). 제품 기본 역할의 내용을 바꿀 때는 옛 줄을 고치지 않고 새 버전 줄을 더한다.
--     첫 배포 전에는 버전 1에 줄을 더하는 것만 그 자리에서 한다(이미 적용된 로컬 DB도 넣기가 그 줄을 채워 대조가 통과한다).
--   - 역할 표 넷은 행 단위 격리가 강제(FORCE)되어 있다 — 이 파일 안에서만 풀고 끝에서 다시 건다(한 파일 = 한 트랜잭션).
SET search_path = mlaa, public;

CREATE TEMP TABLE ref_action (id text PRIMARY KEY, class text NOT NULL, name text NOT NULL, action_group text, agent_ok boolean NOT NULL, mcp_ok boolean NOT NULL, summary text, sort_no integer) ON COMMIT DROP;
INSERT INTO ref_action VALUES
  ('P-ACCOUNT-ISSUE', '일반', '계정 발급 · 폐기', '계정과 구성원', false, false, '새 계정을 만들고 쓰지 않는 계정을 닫는다', '24'),
  ('P-ACCOUNT-LINK', '일반', '사람을 계정에 잇기 · 끊기', '계정과 구성원', false, false, '구성원을 계정에 연결하고 활성화 코드를 보내거나 철회한다', '25'),
  ('P-APPROVER-GRANT', '일반', '승인 역할 주기 · 회수', '권한', false, false, '승인을 맡기는 역할을 주고 거둔다 — 패스키 다시 확인', '29'),
  ('P-ARCH-WRITE', '일반', '아키텍처 문서 쓰기', '설계 문서', false, false, '보안 · 상세 설계를 포함한 초안을 쓴다', '16'),
  ('P-ASSIGN', '일반', '담당 정하기', '일정과 담당', false, false, '기록 · 작업의 담당을 정하거나 푼다 — 담당은 권한을 주지 않음', '9'),
  ('P-AUTH-METHOD', '일반', '내 패스키 더하기·지우기', NULL, false, false, NULL, NULL),
  ('P-BASELINE-CHANGE', '승인', '승인', '승인과 판단', false, false, '올라온 요구 · 결정 · 작업 묶음과 변경 요청을 승인본으로 만든다', '10'),
  ('P-BASELINE-REJECT', '승인', '반려', '승인과 판단', false, false, '올라온 변경 요청을 반려한다', '11'),
  ('P-CANON-SWITCH', '승인', '기준 자료 바꾸기 승인', '승인과 판단', false, false, '가져온 자료를 이 프로젝트의 기준으로 바꾸는 것을 승인한다', '12'),
  ('P-CHANGE-PROPOSE', '일반', '변경 요청 올리기', '요구와 결정', true, true, '승인된 기록을 바꾸자고 요청한다', '5'),
  ('P-DATA-DESIGN-WRITE', '일반', '데이터 설계 문서 쓰기', '설계 문서', false, false, 'ERD · 테이블 · 데이터 전환 초안을 쓴다', '18'),
  ('P-DECISION-WRITE', '일반', '결정 쓰기', '요구와 결정', true, true, '결정을 적어 「제안됨」까지 올린다 — 확정은 승인', '4'),
  ('P-EXPORT', '일반', '확정본 발행', '내보내기', false, false, '승인본으로 확정 문서를 낸다', '22'),
  ('P-GRANT', '일반', '역할 주기 · 회수', '권한', false, false, '다른 계정에 역할을 주고 거둔다 — 남에게 줄 수 있는 범위 안에서', '28'),
  ('P-GROUP-WRITE', '일반', '조직 이름 바꾸기', '조직 설정', false, false, '조직 이름을 바꾼다', '33'),
  ('P-IMPACT-CLOSE', '일반', '재확인 대상 닫기', '요구와 결정', false, false, '바뀐 기록 때문에 다시 볼 곳을 「고침 · 영향 없음」으로 닫는다', '6'),
  ('P-INTERFACE-WRITE', '일반', '인터페이스 문서 쓰기', '설계 문서', false, false, 'API · 외부 연계 초안을 쓴다', '19'),
  ('P-JUDGMENT-ANSWER', '일반', '결정 요청에 답하기', '승인과 판단', false, false, '올라온 물음에 답해 일을 잇는다', '14'),
  ('P-JUDGMENT-DRAFT', '일반', '결정 요청 올리기', '승인과 판단', true, false, '사람의 판단이 필요한 물음을 올린다', '13'),
  ('P-MCP-CONN', '일반', '에이전트 연결 맺기 · 끊기', '연결', false, false, '에이전트 도구가 내 권한 안에서 이 프로젝트에 접속하게 한다', '35'),
  ('P-MEMBER-WRITE', '일반', '구성원 정보 쓰기', '계정과 구성원', false, false, '구성원의 이름 등 정보를 등록하고 고친다 — 연락처 빼고', '26'),
  ('P-OP-ENTITLEMENT', '서비스', '조직 상한 변경(증액·감액·되돌림 — 서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OP-GROUP-RESUME', '서비스', '악용 조직 정지 해제(서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OP-GROUP-SUSPEND', '서비스', '악용 조직 정지(서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OP-INVITE', '서비스', '가입 초대 발급·회수', NULL, false, false, NULL, NULL),
  ('P-OP-LEGAL-DOC', '서비스', '고지 문서 새 판 게시(약관·처리방침·운영 고지 — 서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OP-OWNER-RECOVER', '서비스', '주인 인증 수단 복구 처리(서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OP-PRIVACY-HANDLE', '서비스', '권리 요청 처리·결과 통지(서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OP-REPORT-HANDLE', '서비스', '문의 접수·처리 상태·답변(서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OP-SERVICE-CONTROL', '서비스', '공개 운영 제어(가입 문·하루 상한·신규 가입/초대/일반 메일 제한·중지)', NULL, false, false, NULL, NULL),
  ('P-OP-TRANSFER-CANCEL', '서비스', '소유권 이전 취소(서비스 관리자 — 제한된 취소)', NULL, false, false, NULL, NULL),
  ('P-OP-VIEW-EVENTS', '서비스', '그룹 밖 사건 읽기(운영자)', NULL, false, false, NULL, NULL),
  ('P-ORG-CLOSE', '주인', '조직 폐쇄 요청(소유자 계정 — 실행은 서비스 관리자)', NULL, false, false, NULL, NULL),
  ('P-OWNER-ACCEPT', '일반', '소유권 이전 수락·거절(지정된 후임)', NULL, false, false, NULL, NULL),
  ('P-OWNER-CONTACT', '주인', '소유자 이메일 바꾸기(지금 소유자 본인)', NULL, false, false, NULL, NULL),
  ('P-PLAN-EDIT', '일반', '작업 묶음 안 고치기', '일정과 담당', false, false, '작업 묶음 아래의 작업 구성을 고친다', '8'),
  ('P-PLANNING-WRITE', '일반', '기획 · 분석 문서 쓰기', '설계 문서', false, false, '초안을 만들고 고치고 폐기한다', '15'),
  ('P-POLICY-CHANGE', '주인', '그룹 정책 바꾸기·주인 넘기기', NULL, false, false, NULL, NULL),
  ('P-PREAUTH-CONTACT', '일반', '이메일 인증번호 받기·맞히기(다시 받기 포함)', NULL, false, false, NULL, NULL),
  ('P-PREAUTH-ENROLL', '일반', '등록 키로 첫 접속·패스키 등록', NULL, false, false, NULL, NULL),
  ('P-PREAUTH-LOGIN', '일반', '로그인', NULL, false, false, NULL, NULL),
  ('P-PREAUTH-RECOVER', '일반', '인증 수단 복구 신청(로그인 화면 — 복구 코드·등록 이메일)', NULL, false, false, NULL, NULL),
  ('P-PREAUTH-RECOVERY-REPORT', '일반', '메일 링크로 ''본인 신청 아님'' 신고', NULL, false, false, NULL, NULL),
  ('P-PREAUTH-SIGNUP', '일반', '가입(바로 가입 — 가입 문이 열렸을 때)', NULL, false, false, NULL, NULL),
  ('P-PROJECT', '일반', '프로젝트 설정 · 보관', '조직 설정', false, false, '프로젝트의 설정을 고치고 보관 · 되살리기를 한다 — 프로젝트 역할이면 그 프로젝트만, 조직 전체 역할이면 모든 프로젝트', '32'),
  ('P-PROJECT-CREATE', '일반', '프로젝트 만들기', '조직 설정', false, false, '새 프로젝트를 만든다 — 만든 계정은 그 프로젝트의 관리자가 된다. 있는 프로젝트의 설정 · 보관은 열지 않는다', '31'),
  ('P-PUBLIC', '일반', '공개 고지·문서 보기(로그인 없이)', NULL, false, false, NULL, NULL),
  ('P-RECOVERY-REPORT', '일반', '계정 복구 경고 보기 · 신고', '조직 설정', false, false, '누가 계정 복구를 신청하면 경고를 보고 「본인 아님」을 신고한다', '34'),
  ('P-REPORT-SUBMIT', '일반', '제품 안 문의·권리 요청 쓰기·내 요청 보기', NULL, false, false, NULL, NULL),
  ('P-REQ', '일반', '요구 쓰기', '요구와 결정', true, true, '요구를 만들고 고치고 보관한다 — 승인된 요구는 변경 요청으로', '3'),
  ('P-REVIEW-EXPORT', '일반', '검토본 내보내기', '내보내기', false, false, 'CSV · Markdown · OpenAPI 파일로 내려받는다 — 확정본 아님', '23'),
  ('P-RISK-WRITE', '일반', '위험 · 기술 부채 쓰기', '시험과 위험', false, false, '위험과 기술 부채를 바로 적고 고친다', '21'),
  ('P-ROLE-WRITE', '일반', '역할 만들기 · 고치기', '권한', false, false, '역할을 만들고 세부 권한을 고치고 보관한다', '30'),
  ('P-SCREEN-DESIGN-WRITE', '일반', '화면 설계 문서 쓰기', '설계 문서', false, false, '메뉴 구조 · 화면 설계 · 화면 흐름 초안을 쓴다', '17'),
  ('P-SELF', '일반', '자기 자신에 대한 행위(세션 끝내기·계정 바꾸기·내 제안 철회·내 보안 보기·내 정보 조회·일반 프로필 수정·탈퇴 진입)', NULL, false, false, NULL, NULL),
  ('P-SELF-RECOVERY-CODE', '주인', '본인 복구 코드 발급·다시 발급', NULL, false, false, NULL, NULL),
  ('P-TASK', '일반', '작업 만들기', '일정과 담당', true, true, 'WBS 작업을 만들고 범위 · 완료 기준을 적는다', '7'),
  ('P-TEAM-WRITE', '일반', '팀 관리', '계정과 구성원', false, false, '팀을 만들고 고치고 보관하며 사람을 넣고 뺀다', '27'),
  ('P-TEST-WRITE', '일반', '시험 문서 쓰기', '시험과 위험', false, false, '시험 계획 · 케이스 · 결과 · 결함을 쓴다', '20'),
  ('P-VIEW-CONTENT', '일반', '내용 보기', '프로젝트 보기', true, true, '요구 · 작업 · 결정 · 설계 문서의 본문을 읽는다', '2'),
  ('P-VIEW-META', '일반', '프로젝트 목록 · 활동 기록 보기', '프로젝트 보기', false, false, '어떤 프로젝트가 있고 누가 언제 무엇을 했는지 본다 — 내용은 보지 않음', '1');

CREATE TEMP TABLE ref_role (id uuid PRIMARY KEY, class text NOT NULL, name text NOT NULL) ON COMMIT DROP;
INSERT INTO ref_role VALUES
  ('00000000-0000-7000-8000-0000000000a1', '주인', '소유자'),
  ('00000000-0000-7000-8000-0000000000a2', '일반', '조직 구성원'),
  ('00000000-0000-7000-8000-0000000000a3', '일반', '조직 관리자'),
  ('00000000-0000-7000-8000-0000000000a4', '일반', '프로젝트 관리자'),
  ('00000000-0000-7000-8000-0000000000a5', '일반', '편집자'),
  ('00000000-0000-7000-8000-0000000000a6', '일반', '조회자'),
  ('00000000-0000-7000-8000-0000000000a7', '승인 전용', '승인자'),
  ('00000000-0000-7000-8000-0000000000a8', '서비스', '서비스 관리자');

CREATE TEMP TABLE ref_allowed (role_id uuid, action_id text, scope text NOT NULL, role_class text NOT NULL, act_class text NOT NULL, PRIMARY KEY (role_id, action_id)) ON COMMIT DROP;
INSERT INTO ref_allowed VALUES
  ('00000000-0000-7000-8000-0000000000a1', 'P-ACCOUNT-ISSUE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ACCOUNT-LINK', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-APPROVER-GRANT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ARCH-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ASSIGN', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-BASELINE-CHANGE', '조직', '주인', '승인'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-BASELINE-REJECT', '조직', '주인', '승인'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-CANON-SWITCH', '조직', '주인', '승인'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-CHANGE-PROPOSE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-DATA-DESIGN-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-DECISION-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-EXPORT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-GRANT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-GROUP-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-IMPACT-CLOSE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-INTERFACE-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-JUDGMENT-ANSWER', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-JUDGMENT-DRAFT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-MEMBER-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ORG-CLOSE', '조직', '주인', '주인'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-OWNER-CONTACT', '조직', '주인', '주인'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PLAN-EDIT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PLANNING-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-POLICY-CHANGE', '조직', '주인', '주인'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PROJECT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PROJECT-CREATE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-RECOVERY-REPORT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-REQ', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-REVIEW-EXPORT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-RISK-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ROLE-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-SCREEN-DESIGN-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-SELF-RECOVERY-CODE', '조직', '주인', '주인'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-TASK', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-TEAM-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-TEST-WRITE', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-VIEW-CONTENT', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-VIEW-META', '조직', '주인', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ACCOUNT-ISSUE', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ACCOUNT-LINK', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-APPROVER-GRANT', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-GRANT', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-GROUP-WRITE', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-MEMBER-WRITE', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-PROJECT', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-PROJECT-CREATE', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-RECOVERY-REPORT', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-REVIEW-EXPORT', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ROLE-WRITE', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-TEAM-WRITE', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-VIEW-CONTENT', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-VIEW-META', '조직', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-ARCH-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-ASSIGN', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-CHANGE-PROPOSE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-DATA-DESIGN-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-DECISION-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-EXPORT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-IMPACT-CLOSE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-INTERFACE-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-JUDGMENT-ANSWER', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-JUDGMENT-DRAFT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-MCP-CONN', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-PLAN-EDIT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-PLANNING-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-PROJECT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-REQ', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-REVIEW-EXPORT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-RISK-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-SCREEN-DESIGN-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-TASK', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-TEST-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-VIEW-CONTENT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a4', 'P-VIEW-META', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-ARCH-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-CHANGE-PROPOSE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-DATA-DESIGN-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-DECISION-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-EXPORT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-IMPACT-CLOSE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-INTERFACE-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-JUDGMENT-ANSWER', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-JUDGMENT-DRAFT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-MCP-CONN', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-PLAN-EDIT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-PLANNING-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-REQ', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-REVIEW-EXPORT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-RISK-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-SCREEN-DESIGN-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-TASK', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-TEST-WRITE', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-VIEW-CONTENT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a5', 'P-VIEW-META', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a6', 'P-MCP-CONN', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a6', 'P-REVIEW-EXPORT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a6', 'P-VIEW-CONTENT', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a6', 'P-VIEW-META', '프로젝트', '일반', '일반'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-BASELINE-CHANGE', '프로젝트', '승인 전용', '승인'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-BASELINE-REJECT', '프로젝트', '승인 전용', '승인'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-CANON-SWITCH', '프로젝트', '승인 전용', '승인'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-JUDGMENT-ANSWER', '프로젝트', '승인 전용', '일반'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-JUDGMENT-DRAFT', '프로젝트', '승인 전용', '일반'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-MCP-CONN', '프로젝트', '승인 전용', '일반'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-REVIEW-EXPORT', '프로젝트', '승인 전용', '일반'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-VIEW-CONTENT', '프로젝트', '승인 전용', '일반'),
  ('00000000-0000-7000-8000-0000000000a7', 'P-VIEW-META', '프로젝트', '승인 전용', '일반'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-ENTITLEMENT', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-GROUP-RESUME', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-GROUP-SUSPEND', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-INVITE', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-LEGAL-DOC', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-OWNER-RECOVER', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-PRIVACY-HANDLE', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-REPORT-HANDLE', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-SERVICE-CONTROL', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-TRANSFER-CANCEL', '서비스', '서비스', '서비스'),
  ('00000000-0000-7000-8000-0000000000a8', 'P-OP-VIEW-EVENTS', '서비스', '서비스', '서비스');

CREATE TEMP TABLE ref_grantable (role_id uuid, action_id text, scope text NOT NULL, PRIMARY KEY (role_id, action_id)) ON COMMIT DROP;
INSERT INTO ref_grantable VALUES
  ('00000000-0000-7000-8000-0000000000a1', 'P-ACCOUNT-ISSUE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ACCOUNT-LINK', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-APPROVER-GRANT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ARCH-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ASSIGN', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-CHANGE-PROPOSE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-DATA-DESIGN-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-DECISION-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-EXPORT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-GRANT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-GROUP-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-IMPACT-CLOSE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-INTERFACE-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-JUDGMENT-ANSWER', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-JUDGMENT-DRAFT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-MCP-CONN', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-MEMBER-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PLAN-EDIT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PLANNING-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PROJECT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-PROJECT-CREATE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-RECOVERY-REPORT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-REQ', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-REVIEW-EXPORT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-RISK-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-ROLE-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-SCREEN-DESIGN-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-TASK', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-TEAM-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-TEST-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-VIEW-CONTENT', '조직'),
  ('00000000-0000-7000-8000-0000000000a1', 'P-VIEW-META', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ACCOUNT-ISSUE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ACCOUNT-LINK', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-APPROVER-GRANT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ARCH-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ASSIGN', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-CHANGE-PROPOSE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-DATA-DESIGN-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-DECISION-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-EXPORT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-GRANT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-GROUP-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-IMPACT-CLOSE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-INTERFACE-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-JUDGMENT-ANSWER', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-JUDGMENT-DRAFT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-MCP-CONN', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-MEMBER-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-PLAN-EDIT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-PLANNING-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-PROJECT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-PROJECT-CREATE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-RECOVERY-REPORT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-REQ', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-REVIEW-EXPORT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-RISK-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-ROLE-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-SCREEN-DESIGN-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-TASK', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-TEAM-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-TEST-WRITE', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-VIEW-CONTENT', '조직'),
  ('00000000-0000-7000-8000-0000000000a3', 'P-VIEW-META', '조직');

ALTER TABLE mlaa.access_role NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.access_role_version NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_allowed_action NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grantable_action NO FORCE ROW LEVEL SECURITY;

-- 행위 목록(에이전트가 받나 · MCP 도구로 부를 수 있나는 권한 표의 두 칸 — 둘 다 참이어야 에이전트 입구가 부름)
INSERT INTO mlaa.action (id, agent_ok, mcp_ok, class, name, action_group, summary, sort_no)
SELECT id, agent_ok, mcp_ok, class, name, action_group, summary, sort_no FROM ref_action
ON CONFLICT (id) DO NOTHING;
-- 행위의 표시 칸(이름 · 묶음 · 한 줄 풀이 · 차례)은 덮어쓴다 — 화면에 보이는 글일 뿐 권한 판정 · 역할 · 할당 · 감사가 읽지 않아
-- 바꿔도 지난 기록의 뜻이 바뀌지 않는다. 판정에 쓰는 칸(종류 · 에이전트 · MCP)은 덮지 않고 끝의 대조로 지킨다.
-- 차례는 겹칠 수 없다(유일 색인) — 차례가 바뀌는 줄은 먼저 비운 뒤 채운다(한 문장 안에서 서로 자리를 바꾸다 걸리지 않게)
UPDATE mlaa.action a SET sort_no = NULL FROM ref_action r
WHERE a.id = r.id AND a.sort_no IS DISTINCT FROM r.sort_no;
UPDATE mlaa.action a SET name = r.name, action_group = r.action_group, summary = r.summary, sort_no = r.sort_no
FROM ref_action r
WHERE a.id = r.id AND (a.name, a.action_group, a.summary, a.sort_no) IS DISTINCT FROM (r.name, r.action_group, r.summary, r.sort_no);

-- 계정에 직접 켤 수 있는 행위 — 이 목록에 있는 행위만 예, 나머지는 아니오. 제품이 정하는 값이라 이 파일의 지금 값으로 덮어쓴다
-- (목록을 넓히거나 좁히는 것이 이 파일의 값 변경 하나로 끝난다 — 빠진 행위의 직접 허용 줄은 남고 판정이 다시 본다).
-- 승인 · 주인 · 서비스 행위와 역할 주기 권한이 있어야 작동하는 행위는 넣지 않는다.
CREATE TEMP TABLE ref_direct (id text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO ref_direct VALUES
  ('P-PROJECT-CREATE');
UPDATE mlaa.action a SET direct_ok = (a.id IN (SELECT id FROM ref_direct))
WHERE a.direct_ok IS DISTINCT FROM (a.id IN (SELECT id FROM ref_direct));

-- 제품 기본 역할(조직 없음) — 버전 1
INSERT INTO mlaa.access_role (id, org_id, class, cur_ver)
SELECT id, NULL, class, 1 FROM ref_role
ON CONFLICT (id) DO NOTHING;
INSERT INTO mlaa.access_role_version (role_id, ver, org_id, name, by_id, at, approval_id, self_widen)
SELECT id, 1, NULL, name, NULL, clock_timestamp(), NULL, '없음' FROM ref_role
ON CONFLICT (role_id, ver) DO NOTHING;
INSERT INTO mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
SELECT role_id, 1, action_id, NULL, scope, role_class, act_class FROM ref_allowed
ON CONFLICT (role_id, ver, action_id) DO NOTHING;
INSERT INTO mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
SELECT role_id, 1, action_id, NULL, scope FROM ref_grantable
ON CONFLICT (role_id, ver, action_id) DO NOTHING;

-- 거둔 제품 기본 역할 — 이미 적용된 DB에 남아 있으면 보관한다(줄 · 옛 할당은 지우지 않고 판정과 목록에서 빠진다)
UPDATE mlaa.access_role SET archived_at = clock_timestamp()
WHERE id IN ('00000000-0000-7000-8000-0000000000a9') AND org_id IS NULL AND archived_at IS NULL;

-- 고지 문서 첫 판(게시 · 시행 = 적용 시각)
INSERT INTO mlaa.legal_notice_version (kind, ver, body, effective_at, summary, reconsent, posted_at)
VALUES ('이용약관', 1, '첫 판 — 공개 전 서비스 관리자가 새 판을 게시함', clock_timestamp(), NULL, false, clock_timestamp()),
       ('개인정보 처리방침', 1, '첫 판 — 공개 전 서비스 관리자가 새 판을 게시함', clock_timestamp(), NULL, false, clock_timestamp())
ON CONFLICT (kind, ver) DO NOTHING;

-- 운영 제어 기본값 — 가입 문 닫힘 · 하루 가입 상한 20[가설] · 인증번호 하루 상한 100[가설 — 하루 가입 상한의 다섯 배]. 조직 밖 사건(운영자 없음 · 사유 기본값)과 지금 값
INSERT INTO mlaa.outside_event (id, kind, op_id, action_id, reason, at, ctrl, ctrl_value)
VALUES ('00000000-0000-7000-8000-0000000000e1', '운영 제어 바꿈', NULL, 'P-OP-SERVICE-CONTROL', '기본값', clock_timestamp(), '가입 문', '닫힘'),
       ('00000000-0000-7000-8000-0000000000e2', '운영 제어 바꿈', NULL, 'P-OP-SERVICE-CONTROL', '기본값', clock_timestamp(), '하루 가입 상한', '20'),
       ('00000000-0000-7000-8000-0000000000e3', '운영 제어 바꿈', NULL, 'P-OP-SERVICE-CONTROL', '기본값', clock_timestamp(), '인증번호 하루 상한', '100')
ON CONFLICT (id) DO NOTHING;
INSERT INTO mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
SELECT e.ctrl, e.ctrl_value, e.id, e.at FROM mlaa.outside_event e WHERE e.id IN ('00000000-0000-7000-8000-0000000000e1', '00000000-0000-7000-8000-0000000000e2', '00000000-0000-7000-8000-0000000000e3')
ON CONFLICT (ctrl) DO NOTHING;

-- 대조: 이 파일이 넣으려던 기준 자료와 DB가 다르면 멈춘다(운영 값 · 조직이 만든 역할 · 새 고지 판은 보지 않음)
DO $do$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM ref_action r JOIN mlaa.action a ON a.id = r.id
  WHERE (a.class, a.name, a.action_group, a.agent_ok, a.mcp_ok, a.summary, a.sort_no)
        IS DISTINCT FROM (r.class, r.name, r.action_group, r.agent_ok, r.mcp_ok, r.summary, r.sort_no);
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 행위 % 줄의 칸이 이 파일과 다릅니다', n; END IF;

  SELECT count(*) INTO n FROM mlaa.action a WHERE a.direct_ok IS DISTINCT FROM (a.id IN (SELECT id FROM ref_direct));
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 행위 % 줄의 「직접 켤 수 있음」이 이 파일과 다릅니다', n; END IF;
  SELECT count(*) INTO n FROM ref_direct d WHERE NOT EXISTS (SELECT 1 FROM ref_action r WHERE r.id = d.id AND r.class = '일반');
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 직접 켤 수 있는 행위 % 줄이 행위 목록의 일반 행위가 아닙니다', n; END IF;

  SELECT count(*) INTO n FROM ref_role r JOIN mlaa.access_role a ON a.id = r.id
  WHERE (a.org_id, a.class, a.cur_ver, a.archived_at) IS DISTINCT FROM (NULL::uuid, r.class, 1, NULL::timestamptz);
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 제품 기본 역할 % 줄의 칸이 이 파일과 다릅니다', n; END IF;

  SELECT count(*) INTO n FROM mlaa.access_role WHERE id IN ('00000000-0000-7000-8000-0000000000a9') AND archived_at IS NULL;
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 거둔 제품 기본 역할 % 줄이 보관되지 않았습니다', n; END IF;

  SELECT count(*) INTO n FROM ref_role r JOIN mlaa.access_role_version v ON v.role_id = r.id AND v.ver = 1
  WHERE (v.org_id, v.name, v.self_widen) IS DISTINCT FROM (NULL::uuid, r.name, '없음');
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 제품 기본 역할 버전 % 줄의 칸이 이 파일과 다릅니다', n; END IF;

  SELECT count(*) INTO n FROM (
    (SELECT role_id, action_id, scope, role_class, act_class FROM ref_allowed
     EXCEPT SELECT role_id, action_id, scope, role_class, act_class FROM mlaa.role_allowed_action
            WHERE ver = 1 AND org_id IS NULL AND role_id IN (SELECT id FROM ref_role))
    UNION ALL
    (SELECT role_id, action_id, scope, role_class, act_class FROM mlaa.role_allowed_action
            WHERE ver = 1 AND org_id IS NULL AND role_id IN (SELECT id FROM ref_role)
     EXCEPT SELECT role_id, action_id, scope, role_class, act_class FROM ref_allowed)) d;
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 제품 기본 역할의 허용 행위가 % 줄 다릅니다', n; END IF;

  SELECT count(*) INTO n FROM (
    (SELECT role_id, action_id, scope FROM ref_grantable
     EXCEPT SELECT role_id, action_id, scope FROM mlaa.role_grantable_action
            WHERE ver = 1 AND org_id IS NULL AND role_id IN (SELECT id FROM ref_role))
    UNION ALL
    (SELECT role_id, action_id, scope FROM mlaa.role_grantable_action
            WHERE ver = 1 AND org_id IS NULL AND role_id IN (SELECT id FROM ref_role)
     EXCEPT SELECT role_id, action_id, scope FROM ref_grantable)) d;
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 제품 기본 역할의 줄 수 있는 행위가 % 줄 다릅니다', n; END IF;

  SELECT count(*) INTO n FROM mlaa.legal_notice_version
  WHERE kind IN ('이용약관', '개인정보 처리방침') AND ver = 1 AND body <> '첫 판 — 공개 전 서비스 관리자가 새 판을 게시함';
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 고지 문서 첫 판 % 줄의 본문이 이 파일과 다릅니다', n; END IF;

  SELECT count(*) INTO n FROM mlaa.outside_event
  WHERE id IN ('00000000-0000-7000-8000-0000000000e1', '00000000-0000-7000-8000-0000000000e2', '00000000-0000-7000-8000-0000000000e3')
    AND (kind, action_id, reason, ctrl, ctrl_value) NOT IN (
      ('운영 제어 바꿈', 'P-OP-SERVICE-CONTROL', '기본값', '가입 문', '닫힘'),
      ('운영 제어 바꿈', 'P-OP-SERVICE-CONTROL', '기본값', '하루 가입 상한', '20'),
      ('운영 제어 바꿈', 'P-OP-SERVICE-CONTROL', '기본값', '인증번호 하루 상한', '100'));
  IF n > 0 THEN RAISE EXCEPTION '기준 자료 대조 실패 — 운영 제어 기본값 사건 % 줄의 칸이 이 파일과 다릅니다', n; END IF;
END $do$;

ALTER TABLE mlaa.access_role FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.access_role_version FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_allowed_action FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grantable_action FORCE ROW LEVEL SECURITY;
