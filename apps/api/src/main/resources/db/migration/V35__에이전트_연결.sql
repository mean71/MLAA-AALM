-- 에이전트 연결 — 미리 등록한 프로그램, 사람이 동의해 맺은 연결, 그 연결에 준 자격(해시만).
--   - 연결 하나 = 책임 계정 × 프로젝트 × 프로그램. 끊은 연결을 다시 맺으면 같은 줄을 다시 켠다.
--   - 토큰 · 인가 코드의 원문은 어디에도 두지 않는다(SHA-256 해시만).
--   - 토큰으로 줄을 찾는 때에는 조직을 아직 모른다: 자격 표만 로그인 전 찾기와 같은 꼴의 좁은 읽기 정책을 둔다(찾는 해시의 줄 하나).
CREATE TABLE mlaa.agent_client (
    id uuid NOT NULL,
    name text NOT NULL,
    redirect_path text NOT NULL,
    CONSTRAINT pk_agent_client PRIMARY KEY (id),
    CONSTRAINT ck_agent_client__name CHECK (char_length(name) BETWEEN 1 AND 200),
    CONSTRAINT ck_agent_client__redirect_path CHECK (redirect_path ~ '^/[A-Za-z0-9._~/-]{0,200}$' AND redirect_path !~ '//')
);
COMMENT ON TABLE mlaa.agent_client IS 'CLI 에이전트 프로그램 — 미리 등록한 것만(열린 등록 없음)';
COMMENT ON COLUMN mlaa.agent_client.id IS '프로그램 ID [DI-070]';
COMMENT ON COLUMN mlaa.agent_client.name IS '프로그램 이름 [DI-071]';
COMMENT ON COLUMN mlaa.agent_client.redirect_path IS '돌아갈 주소의 경로 — 호스트는 이 PC(루프백), 포트는 아무 값 [DI-1475]';
GRANT SELECT ON mlaa.agent_client TO mlaa_app, mlaa_maintenance;

CREATE TABLE mlaa.agent_connection (
    org_id uuid NOT NULL,
    id uuid NOT NULL,
    client_id uuid NOT NULL,
    acc_id uuid NOT NULL,
    project_id uuid NOT NULL,
    name text NOT NULL,
    scope_read boolean NOT NULL,
    scope_write boolean NOT NULL,
    consent_apr_id uuid NOT NULL,
    revoked_at timestamptz,
    ver integer NOT NULL,
    CONSTRAINT pk_agent_connection PRIMARY KEY (org_id, id),
    CONSTRAINT uq_agent_connection__target UNIQUE (org_id, acc_id, project_id, client_id),
    CONSTRAINT ck_agent_connection__name CHECK (char_length(name) BETWEEN 1 AND 40 AND name !~ '[\r\n]'),
    CONSTRAINT ck_agent_connection__scope CHECK (scope_read),
    CONSTRAINT ck_agent_connection__ver CHECK (ver >= 1)
);
COMMENT ON TABLE mlaa.agent_connection IS 'MCP 에이전트 연결';
COMMENT ON COLUMN mlaa.agent_connection.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.agent_connection.id IS '연결 ID [DI-072]';
COMMENT ON COLUMN mlaa.agent_connection.client_id IS '프로그램 [DI-073]';
COMMENT ON COLUMN mlaa.agent_connection.acc_id IS '책임 계정 [DI-074]';
COMMENT ON COLUMN mlaa.agent_connection.project_id IS '연결 범위의 프로젝트 [DI-075]';
COMMENT ON COLUMN mlaa.agent_connection.name IS '연결 이름 [DI-1474]';
COMMENT ON COLUMN mlaa.agent_connection.scope_read IS '읽기 범위 [DI-080]';
COMMENT ON COLUMN mlaa.agent_connection.scope_write IS '쓰기 범위 [DI-1473]';
COMMENT ON COLUMN mlaa.agent_connection.consent_apr_id IS '마지막 동의 승인 [DI-993]';
COMMENT ON COLUMN mlaa.agent_connection.revoked_at IS '끊은 때 [DI-079]';
COMMENT ON COLUMN mlaa.agent_connection.ver IS '연결 버전 [DI-1030]';
ALTER TABLE mlaa.agent_connection ADD CONSTRAINT fk_agent_connection__client_id FOREIGN KEY (client_id) REFERENCES mlaa.agent_client (id);
ALTER TABLE mlaa.agent_connection ADD CONSTRAINT fk_agent_connection__acc_id FOREIGN KEY (org_id, acc_id) REFERENCES mlaa.account (org_id, id);
ALTER TABLE mlaa.agent_connection ADD CONSTRAINT fk_agent_connection__project_id FOREIGN KEY (org_id, project_id) REFERENCES mlaa.project (org_id, id);
ALTER TABLE mlaa.agent_connection ADD CONSTRAINT fk_agent_connection__consent_apr_id FOREIGN KEY (org_id, consent_apr_id) REFERENCES mlaa.approval (org_id, id);

CREATE TABLE mlaa.connection_credential (
    org_id uuid NOT NULL,
    id uuid NOT NULL,
    mcp_id uuid NOT NULL,
    consent_apr_id uuid NOT NULL,
    audience text NOT NULL,
    code_hash bytea,
    code_challenge text,
    redirect_uri text,
    code_expire_at timestamptz,
    code_used_at timestamptz,
    access_hash bytea,
    expire_at timestamptz,
    refresh_hash bytea,
    refresh_expire_at timestamptz,
    rotated_at timestamptz,
    prev_id uuid,
    reissue_sealed bytea,
    CONSTRAINT pk_connection_credential PRIMARY KEY (org_id, id),
    CONSTRAINT ck_connection_credential__audience CHECK (char_length(audience) <= 500),
    CONSTRAINT ck_connection_credential__code_hash CHECK (octet_length(code_hash) = 32),
    CONSTRAINT ck_connection_credential__code_challenge CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
    CONSTRAINT ck_connection_credential__redirect_uri CHECK (char_length(redirect_uri) <= 500),
    CONSTRAINT ck_connection_credential__access_hash CHECK (octet_length(access_hash) = 32),
    CONSTRAINT ck_connection_credential__refresh_hash CHECK (octet_length(refresh_hash) = 32),
    CONSTRAINT ck_connection_credential__reissue_sealed CHECK (octet_length(reissue_sealed) BETWEEN 1 AND 4096),
    -- 줄은 인가 코드에서 시작하거나(교환 전에는 토큰 없음) 새로 고침에서 시작한다(앞 줄을 가리킴)
    CONSTRAINT ck_connection_credential__origin CHECK (num_nonnulls(code_hash, prev_id) = 1),
    CONSTRAINT ck_connection_credential__code CHECK (num_nulls(code_hash, code_challenge, redirect_uri, code_expire_at) IN (0, 4)),
    CONSTRAINT ck_connection_credential__tokens CHECK (num_nulls(access_hash, expire_at, refresh_hash, refresh_expire_at) IN (0, 4))
);
COMMENT ON TABLE mlaa.connection_credential IS 'TOK 연결 자격';
COMMENT ON COLUMN mlaa.connection_credential.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.connection_credential.id IS '자격 ID [DI-082]';
COMMENT ON COLUMN mlaa.connection_credential.mcp_id IS '연결 [DI-083]';
COMMENT ON COLUMN mlaa.connection_credential.consent_apr_id IS '이 자격을 낳은 동의 승인 [DI-1036]';
COMMENT ON COLUMN mlaa.connection_credential.audience IS '대상 주소 — 동의 때 고정 [DI-087]';
COMMENT ON COLUMN mlaa.connection_credential.code_hash IS '인가 코드 해시(물리 전용)';
COMMENT ON COLUMN mlaa.connection_credential.code_challenge IS 'PKCE S256 도전값(물리 전용)';
COMMENT ON COLUMN mlaa.connection_credential.redirect_uri IS '인가 때의 돌아갈 주소 — 교환 때 글자까지 같아야 함(물리 전용)';
COMMENT ON COLUMN mlaa.connection_credential.code_expire_at IS '인가 코드 기한(물리 전용)';
COMMENT ON COLUMN mlaa.connection_credential.code_used_at IS '인가 코드를 바꾼 때 — 두 번째 사용을 알아본다(물리 전용)';
COMMENT ON COLUMN mlaa.connection_credential.access_hash IS '접근 토큰 해시 [DI-084]';
COMMENT ON COLUMN mlaa.connection_credential.expire_at IS '접근 토큰 기한 [DI-086]';
COMMENT ON COLUMN mlaa.connection_credential.refresh_hash IS '새로 고침 토큰 해시 [DI-085]';
COMMENT ON COLUMN mlaa.connection_credential.refresh_expire_at IS '새로 고침 토큰 기한 [DI-1037]';
COMMENT ON COLUMN mlaa.connection_credential.rotated_at IS '새것으로 바꾼 때 [DI-088]';
COMMENT ON COLUMN mlaa.connection_credential.prev_id IS '바꾸기 전 자격 [DI-1039]';
COMMENT ON COLUMN mlaa.connection_credential.reissue_sealed IS '유예 안에서 같은 쌍을 다시 주기 위한 봉한 값 [DI-1040]';
ALTER TABLE mlaa.connection_credential ADD CONSTRAINT fk_connection_credential__mcp_id FOREIGN KEY (org_id, mcp_id) REFERENCES mlaa.agent_connection (org_id, id);
ALTER TABLE mlaa.connection_credential ADD CONSTRAINT fk_connection_credential__consent_apr_id FOREIGN KEY (org_id, consent_apr_id) REFERENCES mlaa.approval (org_id, id);
ALTER TABLE mlaa.connection_credential ADD CONSTRAINT fk_connection_credential__prev_id FOREIGN KEY (org_id, prev_id) REFERENCES mlaa.connection_credential (org_id, id);
CREATE UNIQUE INDEX ux_connection_credential__code_hash ON mlaa.connection_credential (code_hash) WHERE code_hash IS NOT NULL;
CREATE UNIQUE INDEX ux_connection_credential__access_hash ON mlaa.connection_credential (access_hash) WHERE access_hash IS NOT NULL;
CREATE UNIQUE INDEX ux_connection_credential__refresh_hash ON mlaa.connection_credential (refresh_hash) WHERE refresh_hash IS NOT NULL;
-- 한 자격에서 갈라지는 새 자격은 하나
CREATE UNIQUE INDEX ux_connection_credential__prev ON mlaa.connection_credential (org_id, prev_id) WHERE prev_id IS NOT NULL;
CREATE INDEX ix_connection_credential__connection ON mlaa.connection_credential (org_id, mcp_id);

GRANT SELECT, INSERT, UPDATE ON mlaa.agent_connection TO mlaa_app;
GRANT SELECT ON mlaa.agent_connection TO mlaa_maintenance;
GRANT SELECT, INSERT, UPDATE ON mlaa.connection_credential TO mlaa_app;
GRANT SELECT ON mlaa.connection_credential TO mlaa_maintenance;
ALTER TABLE mlaa.agent_connection ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.agent_connection FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.agent_connection FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
ALTER TABLE mlaa.connection_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.connection_credential FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.connection_credential FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE POLICY p_auth_lookup ON mlaa.connection_credential FOR SELECT TO mlaa_app
    USING (access_hash = mlaa.auth_key() OR refresh_hash = mlaa.auth_key() OR code_hash = mlaa.auth_key());

ALTER TABLE mlaa.agent_access_log ADD CONSTRAINT fk_agent_access_log__conn_id FOREIGN KEY (org_id, conn_id) REFERENCES mlaa.agent_connection (org_id, id);

-- 동의 전 인가 요청 — 바깥 프로그램의 요청을 사람이 동의하거나 거절할 때까지 둔다. 브라우저는 인가 요청 ID(무작위 값) 하나만 든다.
--   - 아직 프로젝트의 조직 맥락 밖이라 조직 칸이 없다. 대신 ID의 해시에 묶인 그 줄 하나만 읽고 쓴다(목록 조회 없음).
--   - 쓴 줄은 쓴 트랜잭션에서 지우고, 기한이 지난 줄은 정리 작업이 지운다(그래서 지난 줄만은 해시 없이 보인다).
CREATE TABLE mlaa.agent_authorization_request (
    id uuid NOT NULL,
    handle_hash bytea NOT NULL,
    client_id uuid NOT NULL,
    account_id uuid,
    redirect_uri text NOT NULL,
    scope text NOT NULL,
    resource text NOT NULL,
    state text,
    code_challenge text NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    CONSTRAINT pk_agent_authorization_request PRIMARY KEY (id),
    CONSTRAINT uq_agent_authorization_request__handle UNIQUE (handle_hash),
    CONSTRAINT ck_agent_authorization_request__handle CHECK (octet_length(handle_hash) = 32),
    CONSTRAINT ck_agent_authorization_request__redirect_uri CHECK (char_length(redirect_uri) <= 500),
    CONSTRAINT ck_agent_authorization_request__scope CHECK (char_length(scope) BETWEEN 1 AND 100),
    CONSTRAINT ck_agent_authorization_request__resource CHECK (char_length(resource) <= 500),
    CONSTRAINT ck_agent_authorization_request__state CHECK (char_length(state) <= 1024),
    CONSTRAINT ck_agent_authorization_request__code_challenge CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
    CONSTRAINT ck_agent_authorization_request__expires CHECK (expires_at > created_at)
);
COMMENT ON TABLE mlaa.agent_authorization_request IS '동의 전 인가 요청(기술 전용) — 짧게 두고 지움';
COMMENT ON COLUMN mlaa.agent_authorization_request.id IS '줄 열쇠(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.handle_hash IS '인가 요청 ID의 해시 — 원문은 두지 않음(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.client_id IS '요청한 프로그램(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.account_id IS '이 ID를 처음 연 로그인 계정 — 한 번 채우고 바꾸지 않음(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.redirect_uri IS '돌아갈 주소(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.scope IS '요청한 범위(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.resource IS '대상 주소(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.state IS '프로그램이 보낸 state — 그대로 돌려줌(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.code_challenge IS 'PKCE S256 도전값(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.created_at IS '만든 때(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.expires_at IS '기한(기술 전용)';
COMMENT ON COLUMN mlaa.agent_authorization_request.used_at IS '동의 · 거절로 쓴 때(기술 전용)';
ALTER TABLE mlaa.agent_authorization_request ADD CONSTRAINT fk_agent_authorization_request__client_id FOREIGN KEY (client_id) REFERENCES mlaa.agent_client (id);
ALTER TABLE mlaa.agent_authorization_request ADD CONSTRAINT fk_agent_authorization_request__account_id FOREIGN KEY (account_id) REFERENCES mlaa.account (id);
CREATE INDEX ix_agent_authorization_request__expires ON mlaa.agent_authorization_request (expires_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON mlaa.agent_authorization_request TO mlaa_app;
GRANT SELECT, DELETE ON mlaa.agent_authorization_request TO mlaa_maintenance;
ALTER TABLE mlaa.agent_authorization_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.agent_authorization_request FORCE ROW LEVEL SECURITY;
CREATE POLICY p_read ON mlaa.agent_authorization_request FOR SELECT TO mlaa_app USING (handle_hash = mlaa.auth_key() OR expires_at <= now());
CREATE POLICY p_insert ON mlaa.agent_authorization_request FOR INSERT TO mlaa_app WITH CHECK (handle_hash = mlaa.auth_key());
CREATE POLICY p_update ON mlaa.agent_authorization_request FOR UPDATE TO mlaa_app USING (handle_hash = mlaa.auth_key()) WITH CHECK (handle_hash = mlaa.auth_key());
CREATE POLICY p_delete ON mlaa.agent_authorization_request FOR DELETE TO mlaa_app USING (handle_hash = mlaa.auth_key() OR expires_at <= now());
CREATE POLICY p_purge ON mlaa.agent_authorization_request TO mlaa_maintenance USING (true) WITH CHECK (true);

-- 미리 등록한 프로그램
INSERT INTO mlaa.agent_client (id, name, redirect_path)
VALUES ('0199a5c0-0000-7000-8000-000000000001', '코딩 에이전트', '/callback')
ON CONFLICT (id) DO NOTHING;
