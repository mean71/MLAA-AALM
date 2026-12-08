-- API 오류 코드 줄 — API 버전 아래의 딸린 줄. API 하나가 낼 수 있는 오류 코드 기록 하나를 가리킨다.
-- 꼴은 다른 줄 표와 같다: 기록 · 버전 · 줄 ID · 조직 + 줄의 칸. 버전은 고치지 않으므로 줄도 넣기만 한다.

-- LE-88 API 오류 코드 줄 — 조직 경계: 조직 · 생애: API 버전을 따름(옛 버전의 줄도 남음)
CREATE TABLE mlaa.api_error_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    err_id uuid NOT NULL,
    CONSTRAINT pk_api_error_line PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_api_error_line__err UNIQUE (rec_id, ver, err_id)
);
COMMENT ON TABLE mlaa.api_error_line IS 'API 오류 코드 줄 [LE-88]';
COMMENT ON COLUMN mlaa.api_error_line.rec_id IS '줄의 API [DI-144]';
COMMENT ON COLUMN mlaa.api_error_line.ver IS '줄의 API 버전 [DI-145]';
COMMENT ON COLUMN mlaa.api_error_line.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.api_error_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.api_error_line.err_id IS '이 API가 낼 수 있는 오류 코드 기록 [DI-622]';

ALTER TABLE mlaa.api_error_line ADD CONSTRAINT fk_api_error_line__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- API 버전이 오류 코드 줄을 가진다
ALTER TABLE mlaa.api_error_line ADD CONSTRAINT fk_api_error_line__record_2 FOREIGN KEY (org_id, err_id) REFERENCES mlaa.record (org_id, id);  -- 줄이 오류 코드 기록을 가리킨다(같은 조직)
ALTER TABLE mlaa.api_error_line ADD CONSTRAINT fk_api_error_line__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
CREATE INDEX ix_api_error_line__err ON mlaa.api_error_line (err_id);  -- 오류 코드마다 쓰는 API 수를 셀 때

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.api_error_line TO mlaa_app;
GRANT SELECT ON mlaa.api_error_line TO mlaa_maintenance;
ALTER TABLE mlaa.api_error_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.api_error_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.api_error_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(다른 줄 표와 같은 규칙)
CREATE FUNCTION mlaa.tg_api_error_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'api_error_line.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.api_error_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.api_error_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'api_error_line.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_api_error_line__line_id BEFORE INSERT ON mlaa.api_error_line FOR EACH ROW EXECUTE FUNCTION mlaa.tg_api_error_line_id();
