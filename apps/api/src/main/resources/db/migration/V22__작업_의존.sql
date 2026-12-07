-- 작업(WBS 요소) 사이의 의존 — 뒤 작업이 앞 작업을 기다린다. 끊어도 지우지 않고 끊은 시각을 남긴다(다시 걸면 새 줄).
-- 앞 작업은 걸 때의 버전을 함께 고정한다. 풀림은 종류와 상관없이 앞 작업의 완료 하나로 본다(계산 — 저장하지 않는다).
CREATE TABLE mlaa.wbs_dependency (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    after_id uuid NOT NULL,
    before_id uuid NOT NULL,
    before_ver integer NOT NULL CHECK (before_ver >= 1),
    kind text NOT NULL CHECK (kind IN ('산출물 의존', '실행 선행', '검증 의존')),
    ended_at timestamptz,
    CONSTRAINT pk_wbs_dependency PRIMARY KEY (id),
    CONSTRAINT uq_wbs_dependency__org_key UNIQUE (org_id, id),
    CONSTRAINT ck_wbs_dependency__not_self CHECK (after_id <> before_id)
);
COMMENT ON TABLE mlaa.wbs_dependency IS 'WBS 의존 — 작업 사이의 실행 선행 · 산출물 의존 · 검증 의존. 끊어도 지우지 않음';
COMMENT ON COLUMN mlaa.wbs_dependency.id IS '의존 ID [DI-312]';
COMMENT ON COLUMN mlaa.wbs_dependency.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.wbs_dependency.after_id IS '뒤 작업 [DI-179]';
COMMENT ON COLUMN mlaa.wbs_dependency.before_id IS '앞 작업 [DI-180]';
COMMENT ON COLUMN mlaa.wbs_dependency.before_ver IS '앞 작업의 그때 버전 [DI-182]';
COMMENT ON COLUMN mlaa.wbs_dependency.kind IS '의존 종류 [DI-181]';
COMMENT ON COLUMN mlaa.wbs_dependency.ended_at IS '의존 끊은 시각 [DI-313] — 비었으면 지금 걸려 있음';
ALTER TABLE mlaa.wbs_dependency ADD CONSTRAINT fk_wbs_dependency__record_1 FOREIGN KEY (org_id, after_id) REFERENCES mlaa.record (org_id, id);  -- REL-048 뒤 작업이 의존을 가진다
ALTER TABLE mlaa.wbs_dependency ADD CONSTRAINT fk_wbs_dependency__record_version_2 FOREIGN KEY (org_id, before_id, before_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-049 의존이 앞 작업(그때 버전)을 가리킨다
ALTER TABLE mlaa.wbs_dependency ADD CONSTRAINT fk_wbs_dependency__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
-- 끊지 않은 것 사이에서만 (뒤 · 앞 · 종류)가 하나다. 뒤 작업의 의존 찾기도 이 색인을 쓴다
CREATE UNIQUE INDEX ux_wbs_dependency__current ON mlaa.wbs_dependency (org_id, after_id, before_id, kind) WHERE ended_at IS NULL;
-- 앞 작업에서 거꾸로 찾기(뒤 작업 목록 · 다음 작업 계산)
CREATE INDEX ix_wbs_dependency__before ON mlaa.wbs_dependency (org_id, before_id) WHERE ended_at IS NULL;
-- 끊은 시각은 한 번만 적는다(되살리기 없음 — 다시 걸면 새 줄)
CREATE TRIGGER tg_wbs_dependency__ended_once BEFORE UPDATE ON mlaa.wbs_dependency FOR EACH ROW EXECUTE FUNCTION mlaa.tg_write_once('ended_at');
GRANT SELECT, INSERT ON mlaa.wbs_dependency TO mlaa_app;
GRANT UPDATE (ended_at) ON mlaa.wbs_dependency TO mlaa_app;   -- 고칠 수 있는 칸은 끊은 시각 하나
GRANT SELECT ON mlaa.wbs_dependency TO mlaa_maintenance;
ALTER TABLE mlaa.wbs_dependency ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.wbs_dependency FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.wbs_dependency FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
