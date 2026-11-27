-- 물결 0 — 논리 설계 5.4판에서 생성(gen_wave01.py). 손으로 고치지 않는다: 고칠 것은 생성기 · 손 SQL(hand-wave0.sql) · 논리 모델에서.
-- 테이블 27
SET search_path = mlaa, public;

-- LE-01 조직 — 조직 경계: 자체 · 생애: 상태 기계
CREATE TABLE mlaa.organization (
    id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    kind text NOT NULL CHECK (kind IN ('운영 조직', '고객 조직')),
    owner_id uuid NOT NULL,
    tz text NOT NULL CHECK (char_length(tz) BETWEEN 1 AND 64),
    auth_ver integer NOT NULL CHECK (auth_ver >= 1),
    ver integer NOT NULL CHECK (ver >= 1),
    closed_at timestamptz,
    purge_due timestamptz,
    purged_at timestamptz,
    suspended_at timestamptz,
    signup_done_at timestamptz,
    purge_started_at timestamptz,
    signup_addr_hash bytea CHECK (octet_length(signup_addr_hash) = 32),
    CONSTRAINT pk_organization PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.organization.id IS '조직 ID [DI-001]';
COMMENT ON COLUMN mlaa.organization.name IS '조직 이름 [DI-002]';
COMMENT ON COLUMN mlaa.organization.kind IS '조직 종류 [DI-003]';
COMMENT ON COLUMN mlaa.organization.owner_id IS '지금 소유자 계정 [DI-004]';
COMMENT ON COLUMN mlaa.organization.tz IS '조직 시간대 [DI-005]';
COMMENT ON COLUMN mlaa.organization.auth_ver IS '권한 버전 번호 [DI-006]';
COMMENT ON COLUMN mlaa.organization.ver IS '조직 버전 [DI-307]';
COMMENT ON COLUMN mlaa.organization.closed_at IS '조직 폐쇄 시각 [DI-1189]';
COMMENT ON COLUMN mlaa.organization.purge_due IS '조직 삭제 예정 시각 [DI-1190]';
COMMENT ON COLUMN mlaa.organization.purged_at IS '조직 삭제 시각 [DI-1191]';
COMMENT ON COLUMN mlaa.organization.suspended_at IS '조직 정지 시각 [DI-1194]';
COMMENT ON COLUMN mlaa.organization.signup_done_at IS '가입 완료 시각 [DI-1202]';
COMMENT ON COLUMN mlaa.organization.purge_started_at IS '조직 삭제 시작 시각 [DI-1203]';
COMMENT ON COLUMN mlaa.organization.signup_addr_hash IS '가입 주소 해시 [DI-1222] · 개인정보';

-- LE-02 조직 정책 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.org_policy_version (
    org_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    selfapprove boolean NOT NULL,
    session_ttl interval NOT NULL CHECK (session_ttl > interval '0'),
    idle_ttl interval NOT NULL CHECK (idle_ttl > interval '0'),
    groupview boolean NOT NULL,
    conn_kinds jsonb NOT NULL CHECK (jsonb_typeof(conn_kinds) = 'object'),
    CONSTRAINT pk_org_policy_version PRIMARY KEY (org_id, ver)
);
COMMENT ON COLUMN mlaa.org_policy_version.org_id IS '정책의 조직 [DI-008]';
COMMENT ON COLUMN mlaa.org_policy_version.ver IS '조직 정책 버전 번호 [DI-007]';
COMMENT ON COLUMN mlaa.org_policy_version.selfapprove IS '요청자 = 승인자 허용 [DI-009]';
COMMENT ON COLUMN mlaa.org_policy_version.session_ttl IS '세션 유효 시간 [DI-010]';
COMMENT ON COLUMN mlaa.org_policy_version.idle_ttl IS '쉬는 시간 만료 [DI-011]';
COMMENT ON COLUMN mlaa.org_policy_version.groupview IS '조직 전체 조회 켬 [DI-012]';
COMMENT ON COLUMN mlaa.org_policy_version.conn_kinds IS '연결 종류마다 허용 [DI-1348]';

-- LE-03 승인 확인 정책 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.approval_confirm_policy (
    org_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    type text NOT NULL CHECK (type IN ('승인본 변경', '요구 승인', '역할 할당·역할 변경', '정책 바꾸기', '에이전트 연결 만들기')),
    method text NOT NULL CHECK (method IN ('패스키(같은 패스키 재확인)')),
    CONSTRAINT pk_approval_confirm_policy PRIMARY KEY (org_id, ver, type)
);
COMMENT ON COLUMN mlaa.approval_confirm_policy.org_id IS '정책의 조직 [DI-008]';
COMMENT ON COLUMN mlaa.approval_confirm_policy.ver IS '조직 정책 버전 번호 [DI-007]';
COMMENT ON COLUMN mlaa.approval_confirm_policy.type IS '승인 종류 [DI-013]';
COMMENT ON COLUMN mlaa.approval_confirm_policy.method IS '승인 확인 방법 [DI-014]';

-- LE-04 계정 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.account (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('작업', '서비스 관리자', '소유자', '탈퇴 표지')),
    retired_at timestamptz,
    issuer_id uuid,
    ver integer NOT NULL CHECK (ver >= 1),
    CONSTRAINT pk_account PRIMARY KEY (id),
    CONSTRAINT uq_account__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.account.id IS '계정 ID [DI-015]';
COMMENT ON COLUMN mlaa.account.org_id IS '계정의 조직 [DI-016]';
COMMENT ON COLUMN mlaa.account.kind IS '계정 종류 [DI-017]';
COMMENT ON COLUMN mlaa.account.retired_at IS '폐기 시각 [DI-019]';
COMMENT ON COLUMN mlaa.account.issuer_id IS '계정을 발급한 계정 [DI-020]';
COMMENT ON COLUMN mlaa.account.ver IS '계정 버전 [DI-308]';

-- LE-05 구성원 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.member (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    email text NOT NULL CHECK (char_length(email) <= 254 AND position('@' in email) > 1),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    ver integer NOT NULL CHECK (ver >= 1),
    email_verified_at timestamptz,
    email_verified_hash bytea CHECK (octet_length(email_verified_hash) = 32),
    left_at timestamptz,
    erase_due timestamptz,
    erased_at timestamptz,
    held_at timestamptz,
    placeholder boolean,
    phone text CHECK (char_length(phone) <= 500),
    CONSTRAINT pk_member PRIMARY KEY (id),
    CONSTRAINT uq_member__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.member.id IS '구성원 ID [DI-022]';
COMMENT ON COLUMN mlaa.member.org_id IS '구성원의 조직 [DI-023]';
COMMENT ON COLUMN mlaa.member.email IS '이메일 주소 [DI-024] · 개인정보';
COMMENT ON COLUMN mlaa.member.name IS '표시 이름 [DI-025] · 개인정보';
COMMENT ON COLUMN mlaa.member.ver IS '구성원 버전 [DI-309]';
COMMENT ON COLUMN mlaa.member.email_verified_at IS '이메일 인증 시각 [DI-400] · 개인정보';
COMMENT ON COLUMN mlaa.member.email_verified_hash IS '인증한 주소 해시 [DI-401] · 개인정보';
COMMENT ON COLUMN mlaa.member.left_at IS '탈퇴 시각 [DI-1186]';
COMMENT ON COLUMN mlaa.member.erase_due IS '파기 예정 시각 [DI-1187]';
COMMENT ON COLUMN mlaa.member.erased_at IS '파기 시각 [DI-1188]';
COMMENT ON COLUMN mlaa.member.held_at IS '이용 멈춤 시각 [DI-1204]';
COMMENT ON COLUMN mlaa.member.placeholder IS '탈퇴 표지 구성원 [DI-1229]';
COMMENT ON COLUMN mlaa.member.phone IS '휴대폰 번호 [DI-1367] · 개인정보';

-- LE-06 팀 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.team (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    ver integer NOT NULL CHECK (ver >= 1),
    archived_at timestamptz,
    parent_id uuid,
    CONSTRAINT pk_team PRIMARY KEY (id),
    CONSTRAINT uq_team__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.team.id IS '팀 ID [DI-027]';
COMMENT ON COLUMN mlaa.team.org_id IS '팀의 조직 [DI-028]';
COMMENT ON COLUMN mlaa.team.name IS '팀 이름 [DI-029]';
COMMENT ON COLUMN mlaa.team.ver IS '팀 버전 [DI-310]';
COMMENT ON COLUMN mlaa.team.archived_at IS '팀 보관 시각 [DI-317]';
COMMENT ON COLUMN mlaa.team.parent_id IS '상위 팀 [DI-1366]';

-- LE-178 팀 소속 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.team_membership (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    team_id uuid NOT NULL,
    mem_id uuid NOT NULL,
    joined_at timestamptz NOT NULL,
    left_at timestamptz,
    CONSTRAINT pk_team_membership PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.team_membership.id IS '팀 소속 ID [DI-1363]';
COMMENT ON COLUMN mlaa.team_membership.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.team_membership.team_id IS '소속 팀 [DI-030]';
COMMENT ON COLUMN mlaa.team_membership.mem_id IS '소속 구성원 [DI-031]';
COMMENT ON COLUMN mlaa.team_membership.joined_at IS '넣은 때 [DI-1364]';
COMMENT ON COLUMN mlaa.team_membership.left_at IS '뺀 때 [DI-1365]';

-- LE-08 계정 연결 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.account_link (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    acc_id uuid NOT NULL,
    mem_id uuid NOT NULL,
    start timestamptz NOT NULL,
    unlinked_at timestamptz,
    confirm boolean,
    CONSTRAINT pk_account_link PRIMARY KEY (id),
    CONSTRAINT uq_account_link__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.account_link.id IS '연결 기록 ID [DI-033]';
COMMENT ON COLUMN mlaa.account_link.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.account_link.acc_id IS '연결된 계정 [DI-034]';
COMMENT ON COLUMN mlaa.account_link.mem_id IS '연결된 구성원 [DI-035]';
COMMENT ON COLUMN mlaa.account_link.start IS '연결 시각 [DI-036]';
COMMENT ON COLUMN mlaa.account_link.unlinked_at IS '해제 시각 [DI-037]';
COMMENT ON COLUMN mlaa.account_link.confirm IS '다른 연락처·대면 확인 표시 [DI-038]';

-- LE-09 활성화 코드 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.activation_code (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    hash bytea NOT NULL CHECK (octet_length(hash) = 32),
    link_id uuid NOT NULL,
    issuer_id uuid,
    expire timestamptz NOT NULL,
    used_am_id uuid,
    used_device text CHECK (char_length(used_device) <= 500),
    used_at timestamptz,
    revoked_at timestamptz,
    mem_id uuid NOT NULL,
    origin text NOT NULL CHECK (origin IN ('연결 발급', '소유권 이전', '수단 복구', '가입')),
    mail_state text CHECK (mail_state IN ('보냄', '제공자 받음', '되돌아옴', '스팸 신고', '실패')),
    mail_intent uuid,
    CONSTRAINT pk_activation_code PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.activation_code.id IS '활성화 코드 ID [DI-039]';
COMMENT ON COLUMN mlaa.activation_code.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.activation_code.hash IS '활성화 코드 해시 [DI-040]';
COMMENT ON COLUMN mlaa.activation_code.link_id IS '키의 연결 기록 [DI-041]';
COMMENT ON COLUMN mlaa.activation_code.issuer_id IS '발급자 [DI-042]';
COMMENT ON COLUMN mlaa.activation_code.expire IS '키 기한 [DI-043]';
COMMENT ON COLUMN mlaa.activation_code.used_am_id IS '키로 등록된 확인 수단 [DI-044]';
COMMENT ON COLUMN mlaa.activation_code.used_device IS '쓴 기기 종류 [DI-045]';
COMMENT ON COLUMN mlaa.activation_code.used_at IS '쓴 시각 [DI-046]';
COMMENT ON COLUMN mlaa.activation_code.revoked_at IS '키 철회 시각 [DI-047]';
COMMENT ON COLUMN mlaa.activation_code.mem_id IS '코드의 구성원 [DI-968]';
COMMENT ON COLUMN mlaa.activation_code.origin IS '코드 출처 종류 [DI-1026]';
COMMENT ON COLUMN mlaa.activation_code.mail_state IS '링크 메일 발송 상태 [DI-1055]';
COMMENT ON COLUMN mlaa.activation_code.mail_intent IS '링크 메일 발행 의도 ID [DI-1056]';

-- LE-10 가입 초대 — 조직 경계: 전역 · 생애: 상태 기계
CREATE TABLE mlaa.signup_invitation (
    id uuid NOT NULL,
    code bytea NOT NULL CHECK (octet_length(code) = 32),
    expire timestamptz NOT NULL,
    issuer_id uuid NOT NULL,
    used_at timestamptz,
    revoked_at timestamptz,
    CONSTRAINT pk_signup_invitation PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.signup_invitation.id IS '초대 ID [DI-049]';
COMMENT ON COLUMN mlaa.signup_invitation.code IS '초대 코드 해시 [DI-050]';
COMMENT ON COLUMN mlaa.signup_invitation.expire IS '초대 기한 [DI-052]';
COMMENT ON COLUMN mlaa.signup_invitation.issuer_id IS '발급한 서비스 관리자 [DI-053]';
COMMENT ON COLUMN mlaa.signup_invitation.used_at IS '초대 쓴 시각 [DI-054]';
COMMENT ON COLUMN mlaa.signup_invitation.revoked_at IS '초대 회수 시각 [DI-055]';

-- LE-54 이메일 인증번호 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.email_code (
    id uuid NOT NULL,
    org_id uuid,
    mem_id uuid,
    addr_hash bytea NOT NULL CHECK (octet_length(addr_hash) = 32),
    code_hash bytea NOT NULL CHECK (octet_length(code_hash) = 32),
    expire timestamptz NOT NULL,
    tries integer NOT NULL CHECK (tries >= 0),
    used_at timestamptz,
    sent_at timestamptz NOT NULL,
    mail_state text NOT NULL CHECK (mail_state IN ('보냄', '제공자 받음', '되돌아옴', '스팸 신고', '실패')),
    intent uuid NOT NULL,
    purpose text NOT NULL CHECK (purpose IN ('가입', '활성화', '복구 신청', '주소 바꾸기')),
    flow_hash bytea NOT NULL CHECK (octet_length(flow_hash) = 32),
    CONSTRAINT pk_email_code PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.email_code.id IS '인증번호 ID [DI-390]';
COMMENT ON COLUMN mlaa.email_code.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.email_code.mem_id IS '인증번호의 구성원 [DI-391]';
COMMENT ON COLUMN mlaa.email_code.addr_hash IS '보낸 주소 해시 [DI-392] · 개인정보';
COMMENT ON COLUMN mlaa.email_code.code_hash IS '인증번호 해시 [DI-393]';
COMMENT ON COLUMN mlaa.email_code.expire IS '인증번호 기한 [DI-394]';
COMMENT ON COLUMN mlaa.email_code.tries IS '인증번호 시도 수 [DI-395]';
COMMENT ON COLUMN mlaa.email_code.used_at IS '인증번호 쓴 시각 [DI-396]';
COMMENT ON COLUMN mlaa.email_code.sent_at IS '인증번호 보낸 시각 [DI-397]';
COMMENT ON COLUMN mlaa.email_code.mail_state IS '발송 상태 [DI-398]';
COMMENT ON COLUMN mlaa.email_code.intent IS '발행 의도 ID [DI-399]';
COMMENT ON COLUMN mlaa.email_code.purpose IS '인증번호 용도 [DI-1052]';
COMMENT ON COLUMN mlaa.email_code.flow_hash IS '인증번호 흐름 값 해시 [DI-1053]';

-- LE-162 동의·확인 기록 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.consent_record (
    mem_id uuid NOT NULL,
    item text NOT NULL CHECK (item IN ('이용약관 동의', '개인정보 처리방침 고지 확인', '만 14세 이상 자기 확인', '선택 동의(제품 소식 메일)')),
    recorded_at timestamptz NOT NULL,
    org_id uuid NOT NULL,
    ldv_kind text CHECK (ldv_kind IN ('이용약관', '개인정보 처리방침', '운영 고지')),
    ldv_ver integer CHECK (ldv_ver >= 1),
    basis text NOT NULL CHECK (basis IN ('동의', '고지 확인', '자기 확인')),
    choice text NOT NULL CHECK (choice IN ('동의', '거부')),
    CONSTRAINT pk_consent_record PRIMARY KEY (mem_id, item, recorded_at)
);
COMMENT ON COLUMN mlaa.consent_record.mem_id IS '동의한 구성원 [DI-1173]';
COMMENT ON COLUMN mlaa.consent_record.item IS '동의 항목 [DI-1174]';
COMMENT ON COLUMN mlaa.consent_record.recorded_at IS '동의 시각 [DI-1175]';
COMMENT ON COLUMN mlaa.consent_record.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.consent_record.ldv_kind IS '동의 문서 종류 [DI-1176]';
COMMENT ON COLUMN mlaa.consent_record.ldv_ver IS '동의 문서 버전 [DI-1177]';
COMMENT ON COLUMN mlaa.consent_record.basis IS '동의 근거 [DI-1178]';
COMMENT ON COLUMN mlaa.consent_record.choice IS '고른 것 [DI-1179]';

-- LE-161 고지 문서 버전 — 조직 경계: 전역 · 생애: 추가만
CREATE TABLE mlaa.legal_notice_version (
    kind text NOT NULL CHECK (kind IN ('이용약관', '개인정보 처리방침', '운영 고지')),
    ver integer NOT NULL CHECK (ver >= 1),
    body text NOT NULL CHECK (char_length(body) <= 20000),
    effective_at timestamptz NOT NULL,
    summary text CHECK (char_length(summary) <= 20000),
    reconsent boolean NOT NULL,
    posted_at timestamptz NOT NULL,
    CONSTRAINT pk_legal_notice_version PRIMARY KEY (kind, ver)
);
COMMENT ON COLUMN mlaa.legal_notice_version.kind IS '고지 문서 종류 [DI-1166]';
COMMENT ON COLUMN mlaa.legal_notice_version.ver IS '고지 문서 버전 [DI-1167]';
COMMENT ON COLUMN mlaa.legal_notice_version.body IS '고지 문서 본문 [DI-1168]';
COMMENT ON COLUMN mlaa.legal_notice_version.effective_at IS '고지 문서 시행 시각 [DI-1169]';
COMMENT ON COLUMN mlaa.legal_notice_version.summary IS '고지 문서 변경 요지 [DI-1170]';
COMMENT ON COLUMN mlaa.legal_notice_version.reconsent IS '고지 문서 재동의 필요 [DI-1171]';
COMMENT ON COLUMN mlaa.legal_notice_version.posted_at IS '고지 문서 게시 시각 [DI-1172]';

-- LE-11 확인 수단 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.authenticator (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    link_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('패스키')),
    pubkey bytea NOT NULL CHECK (octet_length(pubkey) BETWEEN 1 AND 2048),
    added_at timestamptz NOT NULL,
    removed_at timestamptz,
    cred_id bytea NOT NULL CHECK (octet_length(cred_id) BETWEEN 1 AND 1023),
    last_used timestamptz,
    CONSTRAINT pk_authenticator PRIMARY KEY (id),
    CONSTRAINT uq_authenticator__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.authenticator.id IS '확인 수단 ID [DI-056]';
COMMENT ON COLUMN mlaa.authenticator.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.authenticator.link_id IS '등록한 계정 연결 [DI-057]';
COMMENT ON COLUMN mlaa.authenticator.kind IS '확인 수단 종류 [DI-058]';
COMMENT ON COLUMN mlaa.authenticator.pubkey IS '패스키 공개 쪽 [DI-059]';
COMMENT ON COLUMN mlaa.authenticator.added_at IS '추가 시각 [DI-060]';
COMMENT ON COLUMN mlaa.authenticator.removed_at IS '삭제 시각 [DI-061]';
COMMENT ON COLUMN mlaa.authenticator.cred_id IS '패스키 자격 ID [DI-1048]';
COMMENT ON COLUMN mlaa.authenticator.last_used IS '마지막으로 쓴 때 [DI-1373]';

-- LE-12 로그인 세션 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.login_session (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    token bytea NOT NULL CHECK (octet_length(token) = 32),
    link_id uuid NOT NULL,
    start timestamptz NOT NULL,
    last timestamptz NOT NULL,
    revoked_at timestamptz,
    device text CHECK (char_length(device) <= 500),
    CONSTRAINT pk_login_session PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.login_session.id IS '세션 ID [DI-063]';
COMMENT ON COLUMN mlaa.login_session.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.login_session.token IS '세션 토큰 해시 [DI-064]';
COMMENT ON COLUMN mlaa.login_session.link_id IS '세션의 계정 연결 [DI-065]';
COMMENT ON COLUMN mlaa.login_session.start IS '세션 시작 시각 [DI-067]';
COMMENT ON COLUMN mlaa.login_session.last IS '마지막 활동 시각 [DI-068]';
COMMENT ON COLUMN mlaa.login_session.revoked_at IS '세션 철회 시각 [DI-069]';
COMMENT ON COLUMN mlaa.login_session.device IS '기기와 브라우저 [DI-1374] · 개인정보';

-- LE-153 복구 코드 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.recovery_code (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    link_id uuid NOT NULL,
    hash bytea NOT NULL CHECK (octet_length(hash) = 32),
    issued_at timestamptz NOT NULL,
    used_at timestamptz,
    revoked_at timestamptz,
    CONSTRAINT pk_recovery_code PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.recovery_code.id IS '복구 코드 ID [DI-1010]';
COMMENT ON COLUMN mlaa.recovery_code.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.recovery_code.link_id IS '복구 코드 연결 [DI-1011]';
COMMENT ON COLUMN mlaa.recovery_code.hash IS '복구 코드 해시 [DI-1012]';
COMMENT ON COLUMN mlaa.recovery_code.issued_at IS '복구 코드 발급 시각 [DI-1013]';
COMMENT ON COLUMN mlaa.recovery_code.used_at IS '복구 코드 쓴 시각 [DI-1014]';
COMMENT ON COLUMN mlaa.recovery_code.revoked_at IS '복구 코드 철회 시각 [DI-1015]';

-- LE-16 행위 — 조직 경계: 전역 · 생애: 기준 데이터
CREATE TABLE mlaa.action (
    id text NOT NULL CHECK (id ~ '^P-[A-Z0-9-]+$'),
    agent_ok boolean NOT NULL,
    mcp_ok boolean NOT NULL,
    class text NOT NULL CHECK (class IN ('일반', '승인', '주인', '서비스')),
    cond text CHECK (char_length(cond) <= 20000),
    name text CHECK (char_length(name) BETWEEN 1 AND 200),
    action_group text CHECK (char_length(action_group) <= 500),
    CONSTRAINT pk_action PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.action.id IS '권한 ID [DI-089]';
COMMENT ON COLUMN mlaa.action.agent_ok IS '에이전트가 받을 수 있음 [DI-090]';
COMMENT ON COLUMN mlaa.action.mcp_ok IS 'MCP 도구로 부를 수 있나 [DI-091]';
COMMENT ON COLUMN mlaa.action.class IS '행위 종류 [DI-944]';
COMMENT ON COLUMN mlaa.action.cond IS '행위 조건 [DI-1369]';
COMMENT ON COLUMN mlaa.action.name IS '행위 이름 [DI-1371]';
COMMENT ON COLUMN mlaa.action.action_group IS '행위 묶음 [DI-1372]';

-- LE-17 권한 역할 — 조직 경계: 혼합 · 생애: 상태 기계
CREATE TABLE mlaa.access_role (
    id uuid NOT NULL,
    org_id uuid,
    archived_at timestamptz,
    class text NOT NULL CHECK (class IN ('일반', '승인 전용', '주인', '서비스')),
    cur_ver integer NOT NULL CHECK (cur_ver >= 1),
    CONSTRAINT pk_access_role PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.access_role.id IS '권한 역할 ID [DI-093]';
COMMENT ON COLUMN mlaa.access_role.org_id IS '역할의 조직 [DI-094]';
COMMENT ON COLUMN mlaa.access_role.archived_at IS '역할 보관 시각 [DI-318]';
COMMENT ON COLUMN mlaa.access_role.class IS '역할 종류 [DI-945]';
COMMENT ON COLUMN mlaa.access_role.cur_ver IS '역할 지금 버전 [DI-946]';

-- LE-18 권한 역할 버전 — 조직 경계: 혼합 · 생애: 판 표
CREATE TABLE mlaa.access_role_version (
    role_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    by_id uuid,
    at timestamptz NOT NULL,
    approval_id uuid,
    self_widen text NOT NULL CHECK (self_widen IN ('없음', '자기 계정', '같은 사람의 다른 계정')),
    CONSTRAINT pk_access_role_version PRIMARY KEY (role_id, ver)
);
COMMENT ON COLUMN mlaa.access_role_version.role_id IS '버전의 역할 [DI-095]';
COMMENT ON COLUMN mlaa.access_role_version.ver IS '역할 버전 [DI-096]';
COMMENT ON COLUMN mlaa.access_role_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.access_role_version.name IS '역할 이름 [DI-097]';
COMMENT ON COLUMN mlaa.access_role_version.by_id IS '역할 버전을 만든 계정 [DI-098]';
COMMENT ON COLUMN mlaa.access_role_version.at IS '역할 버전을 만든 시각 [DI-099]';
COMMENT ON COLUMN mlaa.access_role_version.approval_id IS '역할 버전 승인 [DI-947]';
COMMENT ON COLUMN mlaa.access_role_version.self_widen IS '자기 권한 넓힘 표지 [DI-948]';

-- LE-19 역할 허용 행위 — 조직 경계: 혼합 · 생애: 판 표 안
CREATE TABLE mlaa.role_allowed_action (
    role_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    action_id text NOT NULL CHECK (action_id ~ '^P-[A-Z0-9-]+$'),
    org_id uuid,
    scope text NOT NULL CHECK (scope IN ('조직', '프로젝트', '서비스')),
    role_class text NOT NULL CHECK (role_class IN ('일반', '승인 전용', '주인', '서비스')),
    act_class text NOT NULL CHECK (act_class IN ('일반', '승인', '주인', '서비스')),
    CONSTRAINT pk_role_allowed_action PRIMARY KEY (role_id, ver, action_id)
);
COMMENT ON COLUMN mlaa.role_allowed_action.role_id IS '버전의 역할 [DI-095]';
COMMENT ON COLUMN mlaa.role_allowed_action.ver IS '역할 버전 [DI-096]';
COMMENT ON COLUMN mlaa.role_allowed_action.action_id IS '허용 행위 [DI-100]';
COMMENT ON COLUMN mlaa.role_allowed_action.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.role_allowed_action.scope IS '행위의 범위 종류 [DI-101]';
COMMENT ON COLUMN mlaa.role_allowed_action.role_class IS '허용 줄 역할 종류 [DI-1213]';
COMMENT ON COLUMN mlaa.role_allowed_action.act_class IS '허용 줄 행위 종류 [DI-1214]';

-- LE-53 역할 줄 수 있는 행위 — 조직 경계: 혼합 · 생애: 판 표 안
CREATE TABLE mlaa.role_grantable_action (
    role_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    action_id text NOT NULL CHECK (action_id ~ '^P-[A-Z0-9-]+$'),
    org_id uuid,
    scope text NOT NULL CHECK (scope IN ('조직', '프로젝트', '서비스')),
    CONSTRAINT pk_role_grantable_action PRIMARY KEY (role_id, ver, action_id)
);
COMMENT ON COLUMN mlaa.role_grantable_action.role_id IS '버전의 역할 [DI-095]';
COMMENT ON COLUMN mlaa.role_grantable_action.ver IS '역할 버전 [DI-096]';
COMMENT ON COLUMN mlaa.role_grantable_action.action_id IS '줄 수 있는 행위 [DI-388]';
COMMENT ON COLUMN mlaa.role_grantable_action.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.role_grantable_action.scope IS '줄 수 있는 범위 종류 [DI-389]';

-- LE-20 역할 할당 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.role_grant (
    id uuid NOT NULL,
    subject_id uuid NOT NULL,
    role_id uuid NOT NULL,
    role_ver integer NOT NULL CHECK (role_ver >= 1),
    scope_kind text NOT NULL CHECK (scope_kind IN ('조직', '프로젝트', '서비스')),
    scope_prj_id uuid,
    replaces_id uuid,
    org_id uuid NOT NULL,
    by_id uuid,
    basis_kind text NOT NULL CHECK (basis_kind IN ('가입', '주인 넘기기', '명시 할당', '가입 — 첫 업무 계정', '프로젝트 만든 사람')),
    basis_grant_id uuid,
    basis_judged_ver integer CHECK (basis_judged_ver >= 1),
    approval_id uuid,
    at timestamptz NOT NULL,
    same_person boolean NOT NULL,
    transfer_id uuid,
    role_class text NOT NULL CHECK (role_class IN ('일반', '승인 전용', '주인', '서비스')),
    subject_kind text NOT NULL CHECK (subject_kind IN ('작업', '서비스 관리자', '소유자', '탈퇴 표지')),
    CONSTRAINT pk_role_grant PRIMARY KEY (id),
    CONSTRAINT uq_role_grant__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.role_grant.id IS '역할 할당 ID [DI-103]';
COMMENT ON COLUMN mlaa.role_grant.subject_id IS '역할 할당 받는 계정 [DI-104]';
COMMENT ON COLUMN mlaa.role_grant.role_id IS '부여한 역할 [DI-105]';
COMMENT ON COLUMN mlaa.role_grant.role_ver IS '역할 할당 때 역할 버전 [DI-106]';
COMMENT ON COLUMN mlaa.role_grant.scope_kind IS '역할 할당 범위 종류 [DI-107]';
COMMENT ON COLUMN mlaa.role_grant.scope_prj_id IS '범위 프로젝트 [DI-108]';
COMMENT ON COLUMN mlaa.role_grant.replaces_id IS '고친 옛 역할 할당 [DI-363]';
COMMENT ON COLUMN mlaa.role_grant.org_id IS '할당의 조직 [DI-949]';
COMMENT ON COLUMN mlaa.role_grant.by_id IS '할당자 [DI-950]';
COMMENT ON COLUMN mlaa.role_grant.basis_kind IS '할당 근거 종류 [DI-951]';
COMMENT ON COLUMN mlaa.role_grant.basis_grant_id IS '할당 근거 할당 [DI-952]';
COMMENT ON COLUMN mlaa.role_grant.basis_judged_ver IS '할당 근거 판정 버전 [DI-953]';
COMMENT ON COLUMN mlaa.role_grant.approval_id IS '할당 승인 [DI-954]';
COMMENT ON COLUMN mlaa.role_grant.at IS '할당 시각 [DI-955]';
COMMENT ON COLUMN mlaa.role_grant.same_person IS '같은 사람 표지 [DI-956]';
COMMENT ON COLUMN mlaa.role_grant.transfer_id IS '할당을 만든 이전 [DI-987]';
COMMENT ON COLUMN mlaa.role_grant.role_class IS '할당의 역할 종류 [DI-1029]';
COMMENT ON COLUMN mlaa.role_grant.subject_kind IS '받는 계정 종류 [DI-1212]';

-- LE-149 역할 할당 회수 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.role_grant_revocation (
    grant_id uuid NOT NULL,
    org_id uuid NOT NULL,
    by_id uuid NOT NULL,
    basis_grant_id uuid NOT NULL,
    basis_judged_ver integer NOT NULL CHECK (basis_judged_ver >= 1),
    approval_id uuid,
    at timestamptz NOT NULL,
    CONSTRAINT pk_role_grant_revocation PRIMARY KEY (grant_id)
);
COMMENT ON COLUMN mlaa.role_grant_revocation.grant_id IS '회수한 할당 [DI-957]';
COMMENT ON COLUMN mlaa.role_grant_revocation.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.role_grant_revocation.by_id IS '회수자 [DI-958]';
COMMENT ON COLUMN mlaa.role_grant_revocation.basis_grant_id IS '회수 근거 할당 [DI-959]';
COMMENT ON COLUMN mlaa.role_grant_revocation.basis_judged_ver IS '회수 근거 판정 버전 [DI-960]';
COMMENT ON COLUMN mlaa.role_grant_revocation.approval_id IS '회수 승인 [DI-961]';
COMMENT ON COLUMN mlaa.role_grant_revocation.at IS '회수 시각 [DI-962]';

-- LE-24 프로젝트 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.project (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    creator_id uuid NOT NULL,
    archived boolean NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    type text CHECK (type IN ('공공', '제품 회사')),
    CONSTRAINT pk_project PRIMARY KEY (id),
    CONSTRAINT uq_project__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.project.id IS '프로젝트 ID [DI-136]';
COMMENT ON COLUMN mlaa.project.org_id IS '프로젝트의 조직 [DI-137]';
COMMENT ON COLUMN mlaa.project.name IS '프로젝트 이름 [DI-138]';
COMMENT ON COLUMN mlaa.project.creator_id IS '만든 계정 [DI-139]';
COMMENT ON COLUMN mlaa.project.archived IS '프로젝트 보관 상태 [DI-140]';
COMMENT ON COLUMN mlaa.project.ver IS '프로젝트 버전 [DI-311]';
COMMENT ON COLUMN mlaa.project.type IS '프로젝트 유형 [DI-1368]';

-- LE-41 감사 로그 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.audit_log (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    acc_id uuid,
    conn_id uuid,
    action_id text NOT NULL CHECK (action_id ~ '^P-[A-Z0-9-]+$'),
    target_kind text CHECK (target_kind IN ('요구', '결정', 'WBS 요소', '결정 요청', '요구사항 문서', '화면', '화면 흐름', '화면 이동', '테이블', '컬럼', '테이블 관계', '색인', '전환 계획', '전환 회차', 'API', 'API 칸', '오류 코드', '외부 연계', '전문 항목', '아키텍처 요소', '아키텍처 관계', '자산', '신뢰 경계', '위협', '대응책', '시퀀스', '상태 전이', '프로그램 설계', '품질 속성 시나리오', '제약', '정의서 절 글', '그림', '시험 계획', '시험 시나리오', '시험 케이스', '시험 회차', '결함', '헌장', '목표', '성과 지표', '이해관계자', '페르소나', '원 요구', '업무 흐름', '활동', '문제점', '개선', '유스케이스', '위험', '기술 부채', '화면 설계서', '용량 산정', '조회 정의', '조회 항목', '보존 정책 항목', '테이블 제약', '모델링 방침', '무결성 규칙')),
    target_id uuid,
    from_ver integer CHECK (from_ver >= 1),
    to_ver integer CHECK (to_ver >= 1),
    basis text CHECK (char_length(basis) <= 500),
    origin text NOT NULL CHECK (origin IN ('웹', 'MCP', '서버 상태', '가져오기')),
    at timestamptz NOT NULL,
    decision text NOT NULL CHECK (decision IN ('허용', '거부', '버전 불일치')),
    reason text CHECK (reason IN ('권한 없음', '버전 불일치', '볼_권한_없음', '행위_권한_없음', '범위_밖', '권한 버전이 바뀜', '재사용 탐지')),
    src_ver integer NOT NULL CHECK (src_ver >= 1),
    filter text CHECK (char_length(filter) <= 20000),
    CONSTRAINT pk_audit_log PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.audit_log.id IS '감사 로그 ID [DI-260]';
COMMENT ON COLUMN mlaa.audit_log.org_id IS '감사의 조직 [DI-261]';
COMMENT ON COLUMN mlaa.audit_log.acc_id IS '감사 계정 [DI-263]';
COMMENT ON COLUMN mlaa.audit_log.conn_id IS '감사 에이전트 연결 [DI-264]';
COMMENT ON COLUMN mlaa.audit_log.action_id IS '감사 권한 ID [DI-265]';
COMMENT ON COLUMN mlaa.audit_log.target_kind IS '감사 대상 종류 [DI-266]';
COMMENT ON COLUMN mlaa.audit_log.target_id IS '감사 대상 ID [DI-267]';
COMMENT ON COLUMN mlaa.audit_log.from_ver IS '어느 버전에서 [DI-268]';
COMMENT ON COLUMN mlaa.audit_log.to_ver IS '어느 버전으로 [DI-269]';
COMMENT ON COLUMN mlaa.audit_log.basis IS '감사 근거 [DI-270]';
COMMENT ON COLUMN mlaa.audit_log.origin IS '감사 출처 [DI-271]';
COMMENT ON COLUMN mlaa.audit_log.at IS '감사 시각 [DI-272]';
COMMENT ON COLUMN mlaa.audit_log.decision IS '판정 결과 [DI-273]';
COMMENT ON COLUMN mlaa.audit_log.reason IS '거부 이유 [DI-274]';
COMMENT ON COLUMN mlaa.audit_log.src_ver IS '판정에 쓴 원천 버전 [DI-275]';
COMMENT ON COLUMN mlaa.audit_log.filter IS '감사의 거르기 [DI-386]';

-- LE-44 요청 기록 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.request_log (
    subject uuid NOT NULL,
    id text NOT NULL CHECK (char_length(id) BETWEEN 1 AND 200),
    org_id uuid NOT NULL,
    state text NOT NULL CHECK (state IN ('처리 중', '끝남')),
    result text CHECK (char_length(result) <= 500),
    CONSTRAINT pk_request_log PRIMARY KEY (subject, id)
);
COMMENT ON COLUMN mlaa.request_log.subject IS '요청 주체 [DI-289]';
COMMENT ON COLUMN mlaa.request_log.id IS '요청 ID [DI-288]';
COMMENT ON COLUMN mlaa.request_log.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.request_log.state IS '요청 처리 상태 [DI-290]';
COMMENT ON COLUMN mlaa.request_log.result IS '처음 결과 [DI-291]';

-- LE-42 조직 밖 사건 — 조직 경계: 전역 · 생애: 추가만
CREATE TABLE mlaa.outside_event (
    id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('가입 초대 발급', '가입 초대 회수', '로그인 실패(계정 모름)', '인증 수단 복구', '인증 수단 복구 보류', '인증 수단 복구 실패', '인증 수단 복구 신청', '인증 수단 복구 링크 다시 보냄', '복구 통지(재등록 허용)', '복구 통지(완료)', '본인 신청 아님 신고', '신고 기각 — 이어 감', '인증 수단 복구 링크 다시 보내기 거부', '복구 통지(접수 안내)', '복구 통지(보류)', '복구 통지(재개)', '복구 통지(완료 뒤 신고)', '복구 통지(관리자 판단 대기)', '소유권 이전 취소', '문제 보고 상태 바꿈', '문제 보고 답', '운영 제어 바꿈', '고지 문서 게시', '문의 통지', '권리 요청 처리', '권리 요청 결과 통지', '개인정보 파기', '조직 정지', '조직 정지 해제', '조직 상한 바꿈', '조직 폐쇄', '고지 변경 통지', '상한 알림', '연령 확인 접수', '가입 상한 닿음', '외부·인지 접수', '본인 확인', '가입 미완료 정리', '보존 적용', '보존 해제', '공개 승인', '공개 승인 철회', '고지 변경 통지 시작', '백업 파기 반영', '조직 삭제 미룸', '결과 대체 전달', '결과 전달 불가', '접근 권한 변경')),
    op_id uuid,
    action_id text CHECK (action_id ~ '^P-[A-Z0-9-]+$'),
    target uuid,
    reason text CHECK (char_length(reason) <= 20000),
    at timestamptz NOT NULL,
    ops_event_id uuid,
    target_acc_id uuid,
    target_link_id uuid,
    subject_mem_id uuid,
    verify text CHECK (verify IN ('복구 코드 + 등록 이메일')),
    evidence_ref_id uuid,
    email_verified_at timestamptz,
    mail_state text CHECK (mail_state IN ('보냄', '제공자 받음', '되돌아옴', '스팸 신고', '실패')),
    reporter_acc_id uuid,
    reporter_mem_id uuid,
    via text CHECK (via IN ('경고 화면', '메일 링크')),
    report_link bytea CHECK (octet_length(report_link) = 32),
    basis text CHECK (char_length(basis) <= 20000),
    mail_intent uuid,
    basis_kind text CHECK (basis_kind IN ('확인된 보안 사고')),
    ctrl text CHECK (ctrl IN ('가입 문', '하루 가입 상한', '신규 초대', '일반 메일')),
    ctrl_value text CHECK (char_length(ctrl_value) <= 500),
    ctrl_prev text CHECK (char_length(ctrl_prev) <= 500),
    retain_rule text CHECK (char_length(retain_rule) <= 500),
    retain_until timestamptz,
    review_at timestamptz,
    env text CHECK (char_length(env) <= 500),
    deploy_ver text CHECK (char_length(deploy_ver) <= 500),
    gate_ref text CHECK (char_length(gate_ref) <= 500),
    addr_hash bytea CHECK (octet_length(addr_hash) = 32),
    deliver_via text CHECK (deliver_via IN ('내 문의(로그인)', '확인된 다른 연락처', '새 경로(본인 확인 뒤)')),
    subject_name text CHECK (char_length(subject_name) BETWEEN 1 AND 200),
    change_kind text CHECK (change_kind IN ('역할 할당', '역할 회수', '역할 버전 바꾸기', '활성화', '연결 해제', '계정 폐기')),
    perm_before text CHECK (char_length(perm_before) <= 20000),
    perm_after text CHECK (char_length(perm_after) <= 20000),
    CONSTRAINT pk_outside_event PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.outside_event.id IS '조직 밖 사건 ID [DI-276]';
COMMENT ON COLUMN mlaa.outside_event.kind IS '사건 종류 [DI-277]';
COMMENT ON COLUMN mlaa.outside_event.op_id IS '서비스 관리자 ID [DI-278]';
COMMENT ON COLUMN mlaa.outside_event.action_id IS '서비스 관리자 권한 ID [DI-279]';
COMMENT ON COLUMN mlaa.outside_event.target IS '조직 밖 사건 대상 [DI-280]';
COMMENT ON COLUMN mlaa.outside_event.reason IS '조직 밖 사건 이유 [DI-281]';
COMMENT ON COLUMN mlaa.outside_event.at IS '조직 밖 사건 시각 [DI-282]';
COMMENT ON COLUMN mlaa.outside_event.ops_event_id IS '사건이 낸 활성화 코드 [DI-967]';
COMMENT ON COLUMN mlaa.outside_event.target_acc_id IS '복구 대상 계정 [DI-969]';
COMMENT ON COLUMN mlaa.outside_event.target_link_id IS '복구 대상 연결 [DI-970]';
COMMENT ON COLUMN mlaa.outside_event.subject_mem_id IS '확인한 구성원 [DI-971]';
COMMENT ON COLUMN mlaa.outside_event.verify IS '복구 증거 조합 [DI-972]';
COMMENT ON COLUMN mlaa.outside_event.evidence_ref_id IS '복구 신청 [DI-973]';
COMMENT ON COLUMN mlaa.outside_event.email_verified_at IS '확인 이메일 인증 시각 [DI-989] · 개인정보';
COMMENT ON COLUMN mlaa.outside_event.mail_state IS '통지 발송 상태 [DI-1060]';
COMMENT ON COLUMN mlaa.outside_event.reporter_acc_id IS '신고한 계정 [DI-1061]';
COMMENT ON COLUMN mlaa.outside_event.reporter_mem_id IS '신고자 구성원 [DI-1062]';
COMMENT ON COLUMN mlaa.outside_event.via IS '신고 길 [DI-1063]';
COMMENT ON COLUMN mlaa.outside_event.report_link IS '신고 링크 식별자 [DI-1064]';
COMMENT ON COLUMN mlaa.outside_event.basis IS '판단 근거 [DI-1065]';
COMMENT ON COLUMN mlaa.outside_event.mail_intent IS '통지 발행 의도 ID [DI-1066]';
COMMENT ON COLUMN mlaa.outside_event.basis_kind IS '판단 근거 종류 [DI-1152]';
COMMENT ON COLUMN mlaa.outside_event.ctrl IS '운영 제어 [DI-1192]';
COMMENT ON COLUMN mlaa.outside_event.ctrl_value IS '운영 제어 값 [DI-1193]';
COMMENT ON COLUMN mlaa.outside_event.ctrl_prev IS '운영 제어 이전 값 [DI-1195]';
COMMENT ON COLUMN mlaa.outside_event.retain_rule IS '보존 적용 항목 [DI-1215]';
COMMENT ON COLUMN mlaa.outside_event.retain_until IS '보존 적용 끝 [DI-1216]';
COMMENT ON COLUMN mlaa.outside_event.review_at IS '보존 재검토 시점 [DI-1217]';
COMMENT ON COLUMN mlaa.outside_event.env IS '공개 승인 환경 [DI-1218]';
COMMENT ON COLUMN mlaa.outside_event.deploy_ver IS '공개 승인 배포 버전 [DI-1219]';
COMMENT ON COLUMN mlaa.outside_event.gate_ref IS '공개 승인 관문 결과 [DI-1220]';
COMMENT ON COLUMN mlaa.outside_event.addr_hash IS '상한 예외 주소 해시 [DI-1221] · 개인정보';
COMMENT ON COLUMN mlaa.outside_event.deliver_via IS '대체 전달 경로 [DI-1289]';
COMMENT ON COLUMN mlaa.outside_event.subject_name IS '당시 표시 이름 [DI-1290] · 개인정보';
COMMENT ON COLUMN mlaa.outside_event.change_kind IS '접근 권한 변경 종류 [DI-1291]';
COMMENT ON COLUMN mlaa.outside_event.perm_before IS '변경 전 권한 [DI-1292]';
COMMENT ON COLUMN mlaa.outside_event.perm_after IS '변경 뒤 권한 [DI-1293]';

-- ---------------------------------------------------------------- 외래 키
ALTER TABLE mlaa.organization ADD CONSTRAINT fk_organization__account_1 FOREIGN KEY (owner_id) REFERENCES mlaa.account (id) DEFERRABLE INITIALLY DEFERRED;  -- REL-004 조직의 지금 소유자 계정
ALTER TABLE mlaa.org_policy_version ADD CONSTRAINT fk_org_policy_version__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-001 조직이 정책 버전을 쌓는다
ALTER TABLE mlaa.approval_confirm_policy ADD CONSTRAINT fk_approval_confirm_policy__org_policy_version_1 FOREIGN KEY (org_id, ver) REFERENCES mlaa.org_policy_version (org_id, ver);  -- REL-002 정책 버전이 승인 종류별 확인 방법을 가진다
ALTER TABLE mlaa.approval_confirm_policy ADD CONSTRAINT fk_approval_confirm_policy__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.account ADD CONSTRAINT fk_account__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-003 조직이 계정을 발급한다
ALTER TABLE mlaa.account ADD CONSTRAINT fk_account__account_2 FOREIGN KEY (org_id, issuer_id) REFERENCES mlaa.account (org_id, id);  -- REL-394 계정이 계정을 발급한다(가입으로 생긴 소유자 계정은 발급자 없음)
ALTER TABLE mlaa.member ADD CONSTRAINT fk_member__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-005 조직이 구성원을 둔다
ALTER TABLE mlaa.team ADD CONSTRAINT fk_team__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-006 조직이 팀을 둔다(없어도 됨)
ALTER TABLE mlaa.team ADD CONSTRAINT fk_team__team_2 FOREIGN KEY (org_id, parent_id) REFERENCES mlaa.team (org_id, id);  -- REL-309 팀이 상위 팀을 가리킨다
ALTER TABLE mlaa.team_membership ADD CONSTRAINT fk_team_membership__team_1 FOREIGN KEY (org_id, team_id) REFERENCES mlaa.team (org_id, id);  -- REL-392 팀이 소속 줄을 가진다
ALTER TABLE mlaa.team_membership ADD CONSTRAINT fk_team_membership__member_2 FOREIGN KEY (org_id, mem_id) REFERENCES mlaa.member (org_id, id);  -- REL-393 구성원이 소속 줄을 가진다
ALTER TABLE mlaa.team_membership ADD CONSTRAINT fk_team_membership__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.account_link ADD CONSTRAINT fk_account_link__account_1 FOREIGN KEY (org_id, acc_id) REFERENCES mlaa.account (org_id, id);  -- REL-009 계정이 연결 이력을 가진다
ALTER TABLE mlaa.account_link ADD CONSTRAINT fk_account_link__member_2 FOREIGN KEY (org_id, mem_id) REFERENCES mlaa.member (org_id, id);  -- REL-010 구성원이 연결 이력을 가진다
ALTER TABLE mlaa.account_link ADD CONSTRAINT fk_account_link__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.activation_code ADD CONSTRAINT fk_activation_code__account_link_1 FOREIGN KEY (org_id, link_id) REFERENCES mlaa.account_link (org_id, id);  -- REL-011 연결이 활성화 코드를 낸다
ALTER TABLE mlaa.activation_code ADD CONSTRAINT fk_activation_code__account_2 FOREIGN KEY (org_id, issuer_id) REFERENCES mlaa.account (org_id, id);  -- REL-012 발급자가 활성화 코드를 낸다
ALTER TABLE mlaa.activation_code ADD CONSTRAINT fk_activation_code__authenticator_3 FOREIGN KEY (org_id, used_am_id) REFERENCES mlaa.authenticator (org_id, id);  -- REL-013 활성화 코드로 확인 수단이 등록된다
ALTER TABLE mlaa.activation_code ADD CONSTRAINT fk_activation_code__member_4 FOREIGN KEY (org_id, mem_id) REFERENCES mlaa.member (org_id, id);  -- REL-306 코드가 묶인 구성원
ALTER TABLE mlaa.activation_code ADD CONSTRAINT fk_activation_code__organization_5 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.signup_invitation ADD CONSTRAINT fk_signup_invitation__account_1 FOREIGN KEY (issuer_id) REFERENCES mlaa.account (id);  -- REL-014 서비스 관리자가 가입 초대를 낸다
ALTER TABLE mlaa.email_code ADD CONSTRAINT fk_email_code__member_1 FOREIGN KEY (org_id, mem_id) REFERENCES mlaa.member (org_id, id);  -- REL-094 구성원의 이메일에 인증번호를 보낸다
ALTER TABLE mlaa.email_code ADD CONSTRAINT fk_email_code__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.consent_record ADD CONSTRAINT fk_consent_record__member_1 FOREIGN KEY (org_id, mem_id) REFERENCES mlaa.member (org_id, id);  -- REL-351 구성원이 동의·확인한다
ALTER TABLE mlaa.consent_record ADD CONSTRAINT fk_consent_record__legal_notice_version_2 FOREIGN KEY (ldv_kind, ldv_ver) REFERENCES mlaa.legal_notice_version (kind, ver);  -- REL-352 동의·확인이 그때 본 고지 문서 버전
ALTER TABLE mlaa.consent_record ADD CONSTRAINT fk_consent_record__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.authenticator ADD CONSTRAINT fk_authenticator__account_link_1 FOREIGN KEY (org_id, link_id) REFERENCES mlaa.account_link (org_id, id);  -- REL-015 연결이 확인 수단을 가진다
ALTER TABLE mlaa.authenticator ADD CONSTRAINT fk_authenticator__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.login_session ADD CONSTRAINT fk_login_session__account_link_1 FOREIGN KEY (org_id, link_id) REFERENCES mlaa.account_link (org_id, id);  -- REL-016 연결이 로그인 세션을 가진다
ALTER TABLE mlaa.login_session ADD CONSTRAINT fk_login_session__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.recovery_code ADD CONSTRAINT fk_recovery_code__account_link_1 FOREIGN KEY (org_id, link_id) REFERENCES mlaa.account_link (org_id, id);  -- REL-316 연결이 복구 코드를 가진다
ALTER TABLE mlaa.recovery_code ADD CONSTRAINT fk_recovery_code__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.access_role ADD CONSTRAINT fk_access_role__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-023 조직이 권한 역할을 만든다(제품 기본 역할은 조직 없음)
ALTER TABLE mlaa.access_role_version ADD CONSTRAINT fk_access_role_version__access_role_1 FOREIGN KEY (role_id) REFERENCES mlaa.access_role (id);  -- REL-024 권한 역할이 버전을 쌓는다
ALTER TABLE mlaa.access_role_version ADD CONSTRAINT fk_access_role_version__account_2 FOREIGN KEY (by_id) REFERENCES mlaa.account (id);  -- REL-025 계정이 역할 버전을 만든다(제품 기본 역할의 버전은 비움)
ALTER TABLE mlaa.access_role_version ADD CONSTRAINT fk_access_role_version__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.role_allowed_action ADD CONSTRAINT fk_role_allowed_action__access_role_version_1 FOREIGN KEY (role_id, ver) REFERENCES mlaa.access_role_version (role_id, ver);  -- REL-026 역할 버전이 허용 행위를 가진다
ALTER TABLE mlaa.role_allowed_action ADD CONSTRAINT fk_role_allowed_action__action_2 FOREIGN KEY (action_id) REFERENCES mlaa.action (id);  -- REL-027 행위가 역할에 허용된다
ALTER TABLE mlaa.role_allowed_action ADD CONSTRAINT fk_role_allowed_action__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.role_grantable_action ADD CONSTRAINT fk_role_grantable_action__access_role_version_1 FOREIGN KEY (role_id, ver) REFERENCES mlaa.access_role_version (role_id, ver);  -- REL-092 역할 버전이 줄 수 있는 행위를 가진다
ALTER TABLE mlaa.role_grantable_action ADD CONSTRAINT fk_role_grantable_action__action_2 FOREIGN KEY (action_id) REFERENCES mlaa.action (id);  -- REL-093 줄 수 있는 행위는 권한 목록의 행위다
ALTER TABLE mlaa.role_grantable_action ADD CONSTRAINT fk_role_grantable_action__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__account_1 FOREIGN KEY (org_id, subject_id) REFERENCES mlaa.account (org_id, id);  -- REL-028 계정이 역할 할당을 받는다
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__access_role_2 FOREIGN KEY (role_id) REFERENCES mlaa.access_role (id);  -- REL-029 역할 할당이 역할을 가리킨다(판정 참조 — 역할 지금 버전)
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__project_3 FOREIGN KEY (org_id, scope_prj_id) REFERENCES mlaa.project (org_id, id);  -- REL-030 프로젝트 범위 역할 할당이 그 프로젝트를 가리킨다
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__role_grant_4 FOREIGN KEY (org_id, replaces_id) REFERENCES mlaa.role_grant (org_id, id);  -- REL-086 고친 역할 할당이 옛 역할 할당을 가리킨다
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__account_5 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-280 계정이 역할 할당을 부여한다
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__role_grant_7 FOREIGN KEY (org_id, basis_grant_id) REFERENCES mlaa.role_grant (org_id, id);  -- REL-284 역할 할당의 근거 할당
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__access_role_version_8 FOREIGN KEY (role_id, role_ver) REFERENCES mlaa.access_role_version (role_id, ver);  -- REL-303 역할 할당이 역할 할당 때 역할 버전을 남긴다(기록 참조)
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__organization_9 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-305 역할 할당의 조직(사본)
ALTER TABLE mlaa.role_grant_revocation ADD CONSTRAINT fk_role_grant_revocation__role_grant_1 FOREIGN KEY (org_id, grant_id) REFERENCES mlaa.role_grant (org_id, id);  -- REL-279 역할 할당이 회수 하나를 가진다
ALTER TABLE mlaa.role_grant_revocation ADD CONSTRAINT fk_role_grant_revocation__account_2 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-281 계정이 역할 할당을 회수한다
ALTER TABLE mlaa.role_grant_revocation ADD CONSTRAINT fk_role_grant_revocation__role_grant_4 FOREIGN KEY (org_id, basis_grant_id) REFERENCES mlaa.role_grant (org_id, id);  -- REL-285 회수의 근거 할당
ALTER TABLE mlaa.role_grant_revocation ADD CONSTRAINT fk_role_grant_revocation__organization_5 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.project ADD CONSTRAINT fk_project__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-037 조직이 프로젝트를 둔다
ALTER TABLE mlaa.project ADD CONSTRAINT fk_project__account_2 FOREIGN KEY (org_id, creator_id) REFERENCES mlaa.account (org_id, id);  -- REL-038 계정이 프로젝트를 만든다
ALTER TABLE mlaa.audit_log ADD CONSTRAINT fk_audit_log__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- REL-071 조직이 감사 로그를 가진다
ALTER TABLE mlaa.audit_log ADD CONSTRAINT fk_audit_log__account_2 FOREIGN KEY (org_id, acc_id) REFERENCES mlaa.account (org_id, id);  -- REL-072 계정이 감사 주체(출처가 웹·MCP면 늘)
ALTER TABLE mlaa.audit_log ADD CONSTRAINT fk_audit_log__action_3 FOREIGN KEY (action_id) REFERENCES mlaa.action (id);  -- REL-074 감사 로그의 행위
ALTER TABLE mlaa.request_log ADD CONSTRAINT fk_request_log__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__account_1 FOREIGN KEY (op_id) REFERENCES mlaa.account (id);  -- REL-075 서비스 관리자가 조직 밖 사건을 낸다
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__action_2 FOREIGN KEY (action_id) REFERENCES mlaa.action (id);  -- REL-076 조직 밖 사건의 서비스 관리자 행위
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__activation_code_3 FOREIGN KEY (ops_event_id) REFERENCES mlaa.activation_code (id);  -- REL-290 서비스 관리자 사건이 코드를 낸다(방향 바꿈 — 조직 안 표가 조직 밖 사건을 가리키지 않음)
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__account_4 FOREIGN KEY (target_acc_id) REFERENCES mlaa.account (id);  -- REL-291 복구 대상 계정
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__account_link_5 FOREIGN KEY (target_link_id) REFERENCES mlaa.account_link (id);  -- REL-292 복구 대상 연결
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__member_6 FOREIGN KEY (subject_mem_id) REFERENCES mlaa.member (id);  -- REL-293 동일인으로 확인한 구성원
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__account_7 FOREIGN KEY (reporter_acc_id) REFERENCES mlaa.account (id);  -- REL-327 신고한 계정(로그인 신고)
ALTER TABLE mlaa.outside_event ADD CONSTRAINT fk_outside_event__member_8 FOREIGN KEY (reporter_mem_id) REFERENCES mlaa.member (id);  -- REL-328 신고자 구성원(메일 신고는 링크 발급 대상)

-- ---------------------------------------------------------------- 색인(받치는 조회 정의를 옆에 적음)
CREATE INDEX ix_organization__owner_id ON mlaa.organization (owner_id);  -- 받치는 조회 1: Q-0019-26
CREATE INDEX ix_account__org_id ON mlaa.account (org_id);  -- 받치는 조회 1: Q-0040-05
CREATE INDEX ix_account__org_id_kind ON mlaa.account (org_id, kind);  -- 받치는 조회 2: Q-0046-02 · Q-0048-12
CREATE INDEX ix_team__org_id ON mlaa.team (org_id);  -- 받치는 조회 1: Q-0019-16
CREATE INDEX ix_account_link__org_id_acc_id ON mlaa.account_link (org_id, acc_id);  -- 받치는 조회 2: Q-0019-27 · Q-0040-05
CREATE INDEX ix_account_link__org_id_mem_id ON mlaa.account_link (org_id, mem_id);  -- 받치는 조회 3: Q-0019-07 · Q-0019-27 · Q-0040-05
CREATE INDEX ix_activation_code__org_id_issuer_id ON mlaa.activation_code (org_id, issuer_id);  -- 받치는 조회 1: Q-0019-05
CREATE INDEX ix_signup_invitation__issuer_id ON mlaa.signup_invitation (issuer_id);  -- 받치는 조회 1: Q-0040-02
CREATE INDEX ix_authenticator__org_id_link_id ON mlaa.authenticator (org_id, link_id);  -- 받치는 조회 1: Q-0019-12
CREATE INDEX ix_access_role__org_id ON mlaa.access_role (org_id);  -- 받치는 조회 1: Q-0019-13
CREATE INDEX ix_role_grant__org_id_scope_prj_id ON mlaa.role_grant (org_id, scope_prj_id);  -- 받치는 조회 1: Q-0019-19
CREATE INDEX ix_audit_log__org_id ON mlaa.audit_log (org_id);  -- 받치는 조회 1: Q-0019-09
CREATE INDEX ix_audit_log__org_id_acc_id ON mlaa.audit_log (org_id, acc_id);  -- 받치는 조회 1: Q-0023-01
CREATE INDEX ix_audit_log__org_id_target_kind ON mlaa.audit_log (org_id, target_kind);  -- 받치는 조회 1: Q-0019-09
CREATE INDEX ix_outside_event__kind ON mlaa.outside_event (kind);  -- 받치는 조회 5: Q-0019-22 · Q-0040-03 · Q-0040-04 · Q-0040-07 · Q-0040-09
CREATE INDEX ix_outside_event__op_id ON mlaa.outside_event (op_id);  -- 받치는 조회 1: Q-0040-03
CREATE INDEX ix_outside_event__target_acc_id ON mlaa.outside_event (target_acc_id);  -- 받치는 조회 1: Q-0019-22

-- ---------------------------------------------------------------- 권한 · 행 단위 격리
GRANT SELECT, INSERT, UPDATE ON mlaa.organization TO mlaa_app;
GRANT SELECT ON mlaa.organization TO mlaa_maintenance;
ALTER TABLE mlaa.organization ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.organization FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.organization FOR ALL TO mlaa_app, mlaa_maintenance USING (id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.org_policy_version TO mlaa_app;
GRANT SELECT ON mlaa.org_policy_version TO mlaa_maintenance;
ALTER TABLE mlaa.org_policy_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.org_policy_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.org_policy_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.approval_confirm_policy TO mlaa_app;
GRANT SELECT ON mlaa.approval_confirm_policy TO mlaa_maintenance;
ALTER TABLE mlaa.approval_confirm_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.approval_confirm_policy FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.approval_confirm_policy FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.account TO mlaa_app;
GRANT SELECT ON mlaa.account TO mlaa_maintenance;
ALTER TABLE mlaa.account ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.account FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.account FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.member TO mlaa_app;
GRANT SELECT ON mlaa.member TO mlaa_maintenance;
ALTER TABLE mlaa.member ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.member FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.member FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.team TO mlaa_app;
GRANT SELECT ON mlaa.team TO mlaa_maintenance;
ALTER TABLE mlaa.team ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.team FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.team FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.team_membership TO mlaa_app;
GRANT SELECT ON mlaa.team_membership TO mlaa_maintenance;
ALTER TABLE mlaa.team_membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.team_membership FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.team_membership FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.account_link TO mlaa_app;
GRANT SELECT ON mlaa.account_link TO mlaa_maintenance;
ALTER TABLE mlaa.account_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.account_link FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.account_link FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.activation_code TO mlaa_app;
GRANT SELECT ON mlaa.activation_code TO mlaa_maintenance;
ALTER TABLE mlaa.activation_code ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.activation_code FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.activation_code FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.signup_invitation TO mlaa_app;
GRANT SELECT ON mlaa.signup_invitation TO mlaa_maintenance;
-- signup_invitation: 전역 표 — 행 단위 격리 없음
GRANT SELECT, INSERT, UPDATE ON mlaa.email_code TO mlaa_app;
GRANT SELECT ON mlaa.email_code TO mlaa_maintenance;
ALTER TABLE mlaa.email_code ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.email_code FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.email_code FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.consent_record TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.consent_record TO mlaa_maintenance;
ALTER TABLE mlaa.consent_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.consent_record FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.consent_record FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.legal_notice_version TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.legal_notice_version TO mlaa_maintenance;
-- legal_notice_version: 전역 표 — 행 단위 격리 없음
GRANT SELECT, INSERT, UPDATE ON mlaa.authenticator TO mlaa_app;
GRANT SELECT ON mlaa.authenticator TO mlaa_maintenance;
ALTER TABLE mlaa.authenticator ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.authenticator FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.authenticator FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.login_session TO mlaa_app;
GRANT SELECT ON mlaa.login_session TO mlaa_maintenance;
ALTER TABLE mlaa.login_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.login_session FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.login_session FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.recovery_code TO mlaa_app;
GRANT SELECT ON mlaa.recovery_code TO mlaa_maintenance;
ALTER TABLE mlaa.recovery_code ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.recovery_code FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.recovery_code FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.action TO mlaa_app;
GRANT SELECT ON mlaa.action TO mlaa_maintenance;
-- action: 전역 표 — 행 단위 격리 없음
GRANT SELECT, INSERT, UPDATE ON mlaa.access_role TO mlaa_app;
GRANT SELECT ON mlaa.access_role TO mlaa_maintenance;
ALTER TABLE mlaa.access_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.access_role FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.access_role FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id IS NULL OR org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.access_role_version TO mlaa_app;
GRANT SELECT ON mlaa.access_role_version TO mlaa_maintenance;
ALTER TABLE mlaa.access_role_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.access_role_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.access_role_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id IS NULL OR org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.role_allowed_action TO mlaa_app;
GRANT SELECT ON mlaa.role_allowed_action TO mlaa_maintenance;
ALTER TABLE mlaa.role_allowed_action ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_allowed_action FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.role_allowed_action FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id IS NULL OR org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.role_grantable_action TO mlaa_app;
GRANT SELECT ON mlaa.role_grantable_action TO mlaa_maintenance;
ALTER TABLE mlaa.role_grantable_action ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grantable_action FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.role_grantable_action FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id IS NULL OR org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.role_grant TO mlaa_app;
GRANT SELECT ON mlaa.role_grant TO mlaa_maintenance;
ALTER TABLE mlaa.role_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grant FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.role_grant FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.role_grant_revocation TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.role_grant_revocation TO mlaa_maintenance;
ALTER TABLE mlaa.role_grant_revocation ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.role_grant_revocation FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.role_grant_revocation FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.project TO mlaa_app;
GRANT SELECT ON mlaa.project TO mlaa_maintenance;
ALTER TABLE mlaa.project ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.project FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.project FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.audit_log TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.audit_log TO mlaa_maintenance;
ALTER TABLE mlaa.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.audit_log FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.request_log TO mlaa_app;
GRANT SELECT ON mlaa.request_log TO mlaa_maintenance;
ALTER TABLE mlaa.request_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.request_log FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.request_log FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT INSERT ON mlaa.outside_event TO mlaa_app;  -- 넣기만(읽기 권한 없음)
GRANT SELECT ON mlaa.outside_event TO mlaa_maintenance;
-- outside_event: 전역 표 — 행 단위 격리 없음

-- ---------------------------------------------------------------- 손 SQL(hand-wave0.sql — 물리에서 더하는 표 · 뷰 · 트리거 · 부분 유일)
-- [방침 2] 역할 할당은 추가만(요구 0019 4-6-a) — 회수는 회수 표에 줄을 더한다
REVOKE UPDATE ON mlaa.role_grant FROM mlaa_app;

-- 팀 소속(INV-07): 같은 팀에 열린 줄은 하나 · 뺀 때는 넣은 때보다 앞설 수 없다 / 상위 팀은 자기 자신이 아니다(순환은 응용이 위로 따라가며 검사 — INV-238)
CREATE UNIQUE INDEX ux_team_membership__open ON mlaa.team_membership (org_id, team_id, mem_id) WHERE left_at IS NULL;
ALTER TABLE mlaa.team_membership ADD CONSTRAINT ck_team_membership__order CHECK (left_at IS NULL OR left_at >= joined_at);
ALTER TABLE mlaa.team ADD CONSTRAINT ck_team__not_self_parent CHECK (parent_id IS NULL OR parent_id <> id);
CREATE INDEX ix_team_membership__mem ON mlaa.team_membership (org_id, mem_id);   -- 받치는 조회: Q-0019-17(사용자 상세의 팀 소속) · Q-0019-16

-- 이름 유일: 조직 안의 팀 이름(보관 아닌 것) · 프로젝트 이름(화면 PG-SET-01-T1 — 겹치면 거부)
CREATE UNIQUE INDEX ux_team__org_name ON mlaa.team (org_id, name) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX ux_project__org_name ON mlaa.project (org_id, name);

-- 한 계정에 한 때 한 구성원(요구 0019 13-3-b)
CREATE UNIQUE INDEX ux_account_link__active ON mlaa.account_link (org_id, acc_id) WHERE unlinked_at IS NULL;
CREATE INDEX ix_account_link__mem ON mlaa.account_link (org_id, mem_id);        -- 받치는 조회: Q-0019-07(계정 바꾸기) · Q-0019-03

-- 인증 값은 해시만 — 찾는 길은 해시의 유일 색인
CREATE UNIQUE INDEX ux_login_session__token ON mlaa.login_session (token);       -- Q-0019-25(세션 확인 — 요청마다)
CREATE UNIQUE INDEX ux_authenticator__cred ON mlaa.authenticator (cred_id);      -- CMD-0019-05(로그인)
CREATE UNIQUE INDEX ux_signup_invitation__code ON mlaa.signup_invitation (code); -- CMD-0019-01(가입)
CREATE UNIQUE INDEX ux_activation_code__hash ON mlaa.activation_code (hash);     -- Q-0019-06(활성화 확인)

-- [방침 2] 유효 역할 할당 — 회수 줄이 없는 할당. 권한 판정이 요청마다 읽는다(조직의 권한 버전 번호로 캐시)
CREATE VIEW mlaa.v_effective_grant WITH (security_invoker = true) AS
SELECT g.*
FROM mlaa.role_grant g
WHERE NOT EXISTS (SELECT 1 FROM mlaa.role_grant_revocation r WHERE r.grant_id = g.id);
GRANT SELECT ON mlaa.v_effective_grant TO mlaa_app;
CREATE INDEX ix_role_grant__subject ON mlaa.role_grant (org_id, subject_id);     -- 받치는 조회: 권한 판정 · Q-0019-04 · Q-0019-17
CREATE INDEX ix_role_grant__scope_prj ON mlaa.role_grant (org_id, scope_prj_id) WHERE scope_prj_id IS NOT NULL;  -- Q-0019-19(프로젝트 구성원)

-- [방침 7] 운영 제어의 지금 값 — 사건(조직 밖 사건)에서 계산되는 값을 저장해 둔 것. 사건을 넣는 같은 트랜잭션에서 고친다.
-- 대조 검사(시험 기준): 제어마다 지금 값 = 그 제어의 마지막 사건 값
CREATE TABLE mlaa.service_control_current (
    ctrl text NOT NULL CHECK (ctrl IN ('가입 문', '하루 가입 상한', '신규 초대', '일반 메일')),
    ctrl_value text NOT NULL CHECK (char_length(ctrl_value) <= 500),
    changed_event_id uuid NOT NULL REFERENCES mlaa.outside_event (id),
    changed_at timestamptz NOT NULL,
    CONSTRAINT pk_service_control_current PRIMARY KEY (ctrl)
);
GRANT SELECT ON mlaa.service_control_current TO mlaa_app;   -- 읽기만 — 바꾸는 것은 씨앗 · 명령 줄(이전 역할), 물결 3의 운영 역할
GRANT SELECT ON mlaa.service_control_current TO mlaa_maintenance;

-- 감사 로그: 시간 순 목록(Q-0019-09 — 조직 · 프로젝트 이력)과 대상별 이력
CREATE INDEX ix_audit_log__org_at ON mlaa.audit_log (org_id, at DESC);
CREATE INDEX ix_audit_log__target ON mlaa.audit_log (org_id, target_kind, target_id, at DESC);

-- [방침 4] 로그인 전 찾기 — 세션 토큰 · 패스키 자격 ID · 활성화 코드 · 인증번호로 줄을 찾을 때는 조직을 아직 모른다.
-- 앱이 그 처리에서만 SET LOCAL app.scope = 'auth'와 SET LOCAL app.auth_key = '<찾는 값의 16진 글>'을 건다. 정책이 찾는 값에 묶여 있어 **그 키의 줄 하나만** 보인다(다른 줄은 0줄).
-- 읽기만 된다 — 찾은 줄의 org_id로 조직 맥락을 세팅한 뒤에 쓴다.
CREATE FUNCTION mlaa.auth_key() RETURNS bytea LANGUAGE sql STABLE AS $f$
  -- 16진 글은 대문자여도 받는다(대문자로 걸면 조용히 0줄이 되던 것)
  SELECT CASE WHEN current_setting('app.scope', true) = 'auth' AND current_setting('app.auth_key', true) ~ '^([0-9a-fA-F]{2})+$'
              THEN decode(current_setting('app.auth_key', true), 'hex') END
$f$;
CREATE POLICY p_auth_lookup ON mlaa.login_session FOR SELECT TO mlaa_app USING (token = mlaa.auth_key());
CREATE POLICY p_auth_lookup ON mlaa.authenticator FOR SELECT TO mlaa_app USING (cred_id = mlaa.auth_key());
CREATE POLICY p_auth_lookup ON mlaa.activation_code FOR SELECT TO mlaa_app USING (hash = mlaa.auth_key());
CREATE POLICY p_auth_lookup ON mlaa.email_code FOR SELECT TO mlaa_app USING (flow_hash = mlaa.auth_key());

-- 가입 전 이메일 인증번호: 용도가 가입이면 조직이 아직 없다 — 조직 칸이 비고, 그 줄은 인증 범위에서 흐름 값 해시에 묶여서만 넣고 고친다(시도 수 · 쓴 시각)
ALTER TABLE mlaa.email_code ADD CONSTRAINT ck_email_code__org_by_purpose CHECK ((purpose = '가입') = (org_id IS NULL));
CREATE POLICY p_auth_signup ON mlaa.email_code FOR ALL TO mlaa_app
    USING (org_id IS NULL AND flow_hash = mlaa.auth_key()) WITH CHECK (org_id IS NULL AND flow_hash = mlaa.auth_key());
CREATE UNIQUE INDEX ux_email_code__flow ON mlaa.email_code (flow_hash, sent_at);

-- 조직 밖 사건의 셈 — 앱은 이 표를 읽지 못한다. 하루 가입 상한처럼 수가 필요한 곳은 이 함수 하나로(종류 · 기간의 수만 돌려줌)
CREATE FUNCTION mlaa.outside_event_count(p_kind text, p_since timestamptz) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = mlaa AS $f$
  SELECT count(*) FROM mlaa.outside_event WHERE kind = p_kind AND at >= p_since
$f$;
REVOKE ALL ON FUNCTION mlaa.outside_event_count(text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mlaa.outside_event_count(text, timestamptz) TO mlaa_app;

-- [방침 17] 보내기 제한의 셈 — 인증번호 보내기 · 로그인 시도의 창마다 수. 키는 출발지 · 주소를 서버 비밀로 해시한 값(원문을 두지 않음). 짧게 보존(유지 관리 역할이 지난 창을 지움)
CREATE TABLE mlaa.rate_counter (
    bucket text NOT NULL CHECK (char_length(bucket) BETWEEN 1 AND 100),
    key_hash bytea NOT NULL CHECK (octet_length(key_hash) = 32),
    window_start timestamptz NOT NULL,
    hits integer NOT NULL DEFAULT 1 CHECK (hits >= 1),
    CONSTRAINT pk_rate_counter PRIMARY KEY (bucket, key_hash, window_start)
);
GRANT SELECT, INSERT, UPDATE ON mlaa.rate_counter TO mlaa_app;
GRANT SELECT, DELETE ON mlaa.rate_counter TO mlaa_maintenance;
