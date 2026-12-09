-- 에이전트(프로젝트 연결)가 도구를 부른 기록 — 호출마다 한 줄, 목록처럼 여러 기록을 돌려준 호출은 돌려준 기록마다 한 줄.
--   - 추가만: 앱은 읽고 넣기만 한다. 본문 · 토큰 · 비밀값 · 검색어 원문은 담지 않는다.
--   - 1분 창 호출 한도는 따로 세어 두지 않고 이 표에서 센다.
--   - 연결 표를 가리키는 외래 키는 연결 표를 만드는 변경 파일에서 건다.
--   - 행위 다섯은 에이전트가 MCP로 부를 수 있게 연다(이미 적용한 DB의 판정 칸은 기준 자료가 덮어쓰지 않아 여기서 고친다. 빈 DB에서는 고칠 줄이 없고 기준 자료가 같은 값을 넣는다).
CREATE TABLE mlaa.agent_access_log (
    org_id uuid NOT NULL,
    id uuid NOT NULL,
    conn_id uuid NOT NULL,
    rq text NOT NULL,
    tool text NOT NULL,
    action_id text NOT NULL,
    target_id uuid,
    target_ver integer,
    at timestamptz NOT NULL,
    result text NOT NULL,
    CONSTRAINT pk_agent_access_log PRIMARY KEY (org_id, id),
    CONSTRAINT ck_agent_access_log__rq CHECK (char_length(rq) BETWEEN 1 AND 200),
    CONSTRAINT ck_agent_access_log__tool CHECK (char_length(tool) <= 500),
    CONSTRAINT ck_agent_access_log__action_id CHECK (action_id ~ '^P-[A-Z0-9-]+$'),
    CONSTRAINT ck_agent_access_log__target_ver CHECK (target_ver >= 1),
    CONSTRAINT ck_agent_access_log__result CHECK (result IN ('허용', '거부', '실패', '미리보기', '유예 재발급'))
);
COMMENT ON TABLE mlaa.agent_access_log IS 'AGA 에이전트 접근 기록 — 도구 호출마다 한 줄, 추가만';
COMMENT ON COLUMN mlaa.agent_access_log.org_id IS '조직(경계 칸 — 물리 전용)';
COMMENT ON COLUMN mlaa.agent_access_log.id IS '접근 기록 ID [DI-994]';
COMMENT ON COLUMN mlaa.agent_access_log.conn_id IS '호출한 에이전트 연결 [DI-995]';
COMMENT ON COLUMN mlaa.agent_access_log.rq IS '호출의 요청 ID [DI-996]';
COMMENT ON COLUMN mlaa.agent_access_log.tool IS '부른 도구 [DI-997]';
COMMENT ON COLUMN mlaa.agent_access_log.action_id IS '판정한 권한 ID [DI-998]';
COMMENT ON COLUMN mlaa.agent_access_log.target_id IS '하나짜리 조회 · 쓰기의 대상 기록 [DI-999] — 목록이면 비고 반환 대상 줄에';
COMMENT ON COLUMN mlaa.agent_access_log.target_ver IS '그때 대상 버전 [DI-1000]';
COMMENT ON COLUMN mlaa.agent_access_log.at IS '호출 시각 [DI-1001]';
COMMENT ON COLUMN mlaa.agent_access_log.result IS '접근 결과 [DI-1002]';
ALTER TABLE mlaa.agent_access_log ADD CONSTRAINT fk_agent_access_log__organization FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);
ALTER TABLE mlaa.agent_access_log ADD CONSTRAINT fk_agent_access_log__action_id FOREIGN KEY (action_id) REFERENCES mlaa.action (id);
ALTER TABLE mlaa.agent_access_log ADD CONSTRAINT fk_agent_access_log__target_id FOREIGN KEY (org_id, target_id) REFERENCES mlaa.record (org_id, id);

CREATE TABLE mlaa.agent_access_target (
    org_id uuid NOT NULL,
    id uuid NOT NULL,
    no integer NOT NULL,
    rec_id uuid NOT NULL,
    ver integer NOT NULL,
    CONSTRAINT pk_agent_access_target PRIMARY KEY (org_id, id, no),
    CONSTRAINT ck_agent_access_target__no CHECK (no >= 0),
    CONSTRAINT ck_agent_access_target__ver CHECK (ver >= 1)
);
COMMENT ON TABLE mlaa.agent_access_target IS 'AGAR 접근 반환 대상 — 서버가 그 호출에 돌려준 기록과 버전, 추가만';
COMMENT ON COLUMN mlaa.agent_access_target.org_id IS '조직(경계 칸 — 물리 전용)';
COMMENT ON COLUMN mlaa.agent_access_target.id IS '접근 기록 [DI-994]';
COMMENT ON COLUMN mlaa.agent_access_target.no IS '반환 대상 순번 [DI-1003]';
COMMENT ON COLUMN mlaa.agent_access_target.rec_id IS '돌려준 기록 [DI-1004]';
COMMENT ON COLUMN mlaa.agent_access_target.ver IS '돌려준 때의 버전 [DI-1005]';
ALTER TABLE mlaa.agent_access_target ADD CONSTRAINT fk_agent_access_target__id FOREIGN KEY (org_id, id) REFERENCES mlaa.agent_access_log (org_id, id);
ALTER TABLE mlaa.agent_access_target ADD CONSTRAINT fk_agent_access_target__rec_id FOREIGN KEY (org_id, rec_id) REFERENCES mlaa.record (org_id, id);

-- 연결마다의 창 · 조직 합계의 창을 센다
CREATE INDEX ix_agent_access_log__conn_at ON mlaa.agent_access_log (org_id, conn_id, at);
CREATE INDEX ix_agent_access_log__org_at ON mlaa.agent_access_log (org_id, at);

GRANT SELECT, INSERT ON mlaa.agent_access_log TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.agent_access_log TO mlaa_maintenance;
GRANT SELECT, INSERT ON mlaa.agent_access_target TO mlaa_app;
GRANT SELECT ON mlaa.agent_access_target TO mlaa_maintenance;
ALTER TABLE mlaa.agent_access_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.agent_access_log FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.agent_access_log FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
ALTER TABLE mlaa.agent_access_target ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.agent_access_target FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.agent_access_target FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

UPDATE mlaa.action SET agent_ok = true, mcp_ok = true
 WHERE id IN ('P-VIEW-CONTENT', 'P-REQ', 'P-DECISION-WRITE', 'P-TASK', 'P-CHANGE-PROPOSE');
