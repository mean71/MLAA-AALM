-- 결정 내용 항목(조항) — 결정 버전 아래의 딸린 줄. 조항마다 다른 결정이 대체할 수 있다(추적 링크의 대상 조항이 조항 번호를 가리킨다).
-- 꼴은 다른 줄 표와 같다: 기록 · 버전 · 줄 ID · 조직 + 줄의 칸. 버전은 고치지 않으므로 줄도 넣기만 한다.

-- LE-49 결정 내용 항목 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.decision_clause (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    clause_no text NOT NULL CHECK (char_length(clause_no) BETWEEN 1 AND 50),
    text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 20000),
    CONSTRAINT pk_decision_clause PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_decision_clause__clause_no UNIQUE (rec_id, ver, clause_no)
);
COMMENT ON TABLE mlaa.decision_clause IS '결정 내용 항목 [LE-49]';
COMMENT ON COLUMN mlaa.decision_clause.rec_id IS '조항의 결정 [DI-345]';
COMMENT ON COLUMN mlaa.decision_clause.ver IS '조항의 결정 버전 [DI-346]';
COMMENT ON COLUMN mlaa.decision_clause.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.decision_clause.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.decision_clause.clause_no IS '조항 번호 [DI-347]';
COMMENT ON COLUMN mlaa.decision_clause.text IS '조항 본문 [DI-348]';

ALTER TABLE mlaa.decision_clause ADD CONSTRAINT fk_decision_clause__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 결정 버전이 조항을 가진다
ALTER TABLE mlaa.decision_clause ADD CONSTRAINT fk_decision_clause__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.decision_clause TO mlaa_app;
GRANT SELECT ON mlaa.decision_clause TO mlaa_maintenance;
ALTER TABLE mlaa.decision_clause ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.decision_clause FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.decision_clause FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(수용 기준 줄과 같은 규칙)
CREATE FUNCTION mlaa.tg_decision_clause_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'decision_clause.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.decision_clause WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.decision_clause WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'decision_clause.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_decision_clause__line_id BEFORE INSERT ON mlaa.decision_clause FOR EACH ROW EXECUTE FUNCTION mlaa.tg_decision_clause_line_id();
