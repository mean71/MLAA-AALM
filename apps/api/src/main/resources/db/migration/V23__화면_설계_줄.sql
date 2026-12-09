-- 화면 설계서의 딸린 줄 여섯 — 화면 항목(구성요소 · 영역) · 영역 배치 · 동작 · 입력 검증 · 권한별 차이 · 상태 문구.
-- 꼴은 다른 줄 표와 같다: 기록 · 버전 · 줄 ID · 조직 + 줄의 칸. 버전은 고치지 않으므로 줄도 넣기만 한다.
-- 같은 버전 안 줄 사이의 가리킴(항목의 부모 영역 · 배치의 영역 · 동작 · 검증의 대상 항목)은 번호 글로 두고 종류 정의의 줄 가리킴 검사가 본다.

-- LE-70 화면 항목 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.screen_item_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    item_no text NOT NULL CHECK (char_length(item_no) BETWEEN 1 AND 20),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    item_kind text NOT NULL CHECK (item_kind IN ('입력', '표시', '버튼', '링크', '표', '영역')),
    parent_no text CHECK (char_length(parent_no) BETWEEN 1 AND 20),
    ui_type text CHECK (char_length(ui_type) BETWEEN 1 AND 50),
    expr text CHECK (char_length(expr) BETWEEN 1 AND 50),
    size text CHECK (char_length(size) BETWEEN 1 AND 20),
    icon text CHECK (char_length(icon) BETWEEN 1 AND 50),
    required boolean,
    default_value text CHECK (char_length(default_value) BETWEEN 1 AND 500),
    fmt text CHECK (char_length(fmt) BETWEEN 1 AND 500),
    calc_rule text CHECK (char_length(calc_rule) BETWEEN 1 AND 4000),
    meaning text CHECK (char_length(meaning) BETWEEN 1 AND 4000),
    example text CHECK (char_length(example) BETWEEN 1 AND 1000),
    columns_text text CHECK (char_length(columns_text) BETWEEN 1 AND 4000),
    options_text text CHECK (char_length(options_text) BETWEEN 1 AND 4000),
    CONSTRAINT pk_screen_item_line PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_screen_item_line__item_no UNIQUE (rec_id, ver, item_no)
);
COMMENT ON TABLE mlaa.screen_item_line IS '화면 항목 [LE-70]';
COMMENT ON COLUMN mlaa.screen_item_line.rec_id IS '줄의 화면 설계서';
COMMENT ON COLUMN mlaa.screen_item_line.ver IS '줄의 화면 설계서 버전';
COMMENT ON COLUMN mlaa.screen_item_line.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.screen_item_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.screen_item_line.item_no IS '화면 항목 번호 [DI-503]';
COMMENT ON COLUMN mlaa.screen_item_line.name IS '화면 항목 이름 [DI-504]';
COMMENT ON COLUMN mlaa.screen_item_line.item_kind IS '화면 항목 종류 [DI-505]';
COMMENT ON COLUMN mlaa.screen_item_line.parent_no IS '부모 영역(같은 버전 안 영역 항목의 번호) [DI-1274]';
COMMENT ON COLUMN mlaa.screen_item_line.ui_type IS '화면 항목 UI 유형 [DI-1431]';
COMMENT ON COLUMN mlaa.screen_item_line.expr IS '화면 항목 표현 [DI-1432]';
COMMENT ON COLUMN mlaa.screen_item_line.size IS '화면 항목 크기 [DI-1433]';
COMMENT ON COLUMN mlaa.screen_item_line.icon IS '화면 항목 아이콘 [DI-1434]';
COMMENT ON COLUMN mlaa.screen_item_line.required IS '화면 항목 필수 [DI-506]';
COMMENT ON COLUMN mlaa.screen_item_line.default_value IS '화면 항목 기본값 [DI-507]';
COMMENT ON COLUMN mlaa.screen_item_line.fmt IS '화면 항목 형식 [DI-509]';
COMMENT ON COLUMN mlaa.screen_item_line.calc_rule IS '화면 항목 계산 규칙 [DI-1272]';
COMMENT ON COLUMN mlaa.screen_item_line.meaning IS '화면 항목 값 뜻 [DI-1392]';
COMMENT ON COLUMN mlaa.screen_item_line.example IS '화면 항목 예시 값 [DI-1393]';
COMMENT ON COLUMN mlaa.screen_item_line.columns_text IS '화면 항목 열 이름(한 줄에 하나) [DI-1394]';
COMMENT ON COLUMN mlaa.screen_item_line.options_text IS '화면 항목 선택지(한 줄에 하나) [DI-1395]';

ALTER TABLE mlaa.screen_item_line ADD CONSTRAINT fk_screen_item_line__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 화면 설계서 버전이 줄을 가진다
ALTER TABLE mlaa.screen_item_line ADD CONSTRAINT fk_screen_item_line__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.screen_item_line TO mlaa_app;
GRANT SELECT ON mlaa.screen_item_line TO mlaa_maintenance;
ALTER TABLE mlaa.screen_item_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.screen_item_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.screen_item_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(다른 줄 표와 같은 규칙)
CREATE FUNCTION mlaa.tg_screen_item_line_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'screen_item_line.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.screen_item_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.screen_item_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'screen_item_line.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_screen_item_line__line_id BEFORE INSERT ON mlaa.screen_item_line FOR EACH ROW EXECUTE FUNCTION mlaa.tg_screen_item_line_line_id();

-- LE-181 화면 영역 배치 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.screen_area_layout_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    area_no text NOT NULL CHECK (char_length(area_no) BETWEEN 1 AND 20),
    place text NOT NULL CHECK (place IN ('위', '본문', '옆', '아래')),
    width integer CHECK (width BETWEEN 1 AND 12),
    shape text CHECK (char_length(shape) BETWEEN 1 AND 50),
    layout text CHECK (char_length(layout) BETWEEN 1 AND 50),
    align text CHECK (char_length(align) BETWEEN 1 AND 50),
    side text CHECK (char_length(side) BETWEEN 1 AND 50),
    CONSTRAINT pk_screen_area_layout_line PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_screen_area_layout_line__area_no UNIQUE (rec_id, ver, area_no)
);
COMMENT ON TABLE mlaa.screen_area_layout_line IS '화면 영역 배치 [LE-181]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.rec_id IS '줄의 화면 설계서';
COMMENT ON COLUMN mlaa.screen_area_layout_line.ver IS '줄의 화면 설계서 버전';
COMMENT ON COLUMN mlaa.screen_area_layout_line.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.screen_area_layout_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.screen_area_layout_line.area_no IS '배치할 영역(같은 버전 안 영역 항목의 번호) [DI-1435]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.place IS '영역 자리 [DI-1436]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.width IS '영역 폭(12칸 가운데 몫) [DI-1437]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.shape IS '영역 모양 [DI-1438]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.layout IS '영역 항목 배치 [DI-1439]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.align IS '영역 정렬 [DI-1440]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.side IS '영역 쪽 [DI-1441]';

ALTER TABLE mlaa.screen_area_layout_line ADD CONSTRAINT fk_screen_area_layout_line__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 화면 설계서 버전이 줄을 가진다
ALTER TABLE mlaa.screen_area_layout_line ADD CONSTRAINT fk_screen_area_layout_line__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.screen_area_layout_line TO mlaa_app;
GRANT SELECT ON mlaa.screen_area_layout_line TO mlaa_maintenance;
ALTER TABLE mlaa.screen_area_layout_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.screen_area_layout_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.screen_area_layout_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(다른 줄 표와 같은 규칙)
CREATE FUNCTION mlaa.tg_screen_area_layout_line_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'screen_area_layout_line.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.screen_area_layout_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.screen_area_layout_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'screen_area_layout_line.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_screen_area_layout_line__line_id BEFORE INSERT ON mlaa.screen_area_layout_line FOR EACH ROW EXECUTE FUNCTION mlaa.tg_screen_area_layout_line_line_id();

-- LE-71 화면 동작 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.screen_action_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    action_no text NOT NULL CHECK (char_length(action_no) BETWEEN 1 AND 20),
    trigger_text text CHECK (char_length(trigger_text) BETWEEN 1 AND 50),
    item_no text CHECK (char_length(item_no) BETWEEN 1 AND 20),
    cond text CHECK (char_length(cond) BETWEEN 1 AND 4000),
    process text CHECK (char_length(process) BETWEEN 1 AND 4000),
    message text CHECK (char_length(message) BETWEEN 1 AND 4000),
    on_fail text CHECK (char_length(on_fail) BETWEEN 1 AND 4000),
    CONSTRAINT pk_screen_action_line PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_screen_action_line__action_no UNIQUE (rec_id, ver, action_no)
);
COMMENT ON TABLE mlaa.screen_action_line IS '화면 동작 [LE-71]';
COMMENT ON COLUMN mlaa.screen_action_line.rec_id IS '줄의 화면 설계서';
COMMENT ON COLUMN mlaa.screen_action_line.ver IS '줄의 화면 설계서 버전';
COMMENT ON COLUMN mlaa.screen_action_line.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.screen_action_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.screen_action_line.action_no IS '화면 동작 번호 [DI-510]';
COMMENT ON COLUMN mlaa.screen_action_line.trigger_text IS '동작 계기 [DI-511]';
COMMENT ON COLUMN mlaa.screen_action_line.item_no IS '동작 대상 항목 번호 [DI-512]';
COMMENT ON COLUMN mlaa.screen_action_line.cond IS '동작 조건 [DI-513]';
COMMENT ON COLUMN mlaa.screen_action_line.process IS '동작 처리 [DI-1396]';
COMMENT ON COLUMN mlaa.screen_action_line.message IS '동작 메시지 [DI-516]';
COMMENT ON COLUMN mlaa.screen_action_line.on_fail IS '동작 실패 처리 [DI-1400]';

ALTER TABLE mlaa.screen_action_line ADD CONSTRAINT fk_screen_action_line__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 화면 설계서 버전이 줄을 가진다
ALTER TABLE mlaa.screen_action_line ADD CONSTRAINT fk_screen_action_line__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.screen_action_line TO mlaa_app;
GRANT SELECT ON mlaa.screen_action_line TO mlaa_maintenance;
ALTER TABLE mlaa.screen_action_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.screen_action_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.screen_action_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(다른 줄 표와 같은 규칙)
CREATE FUNCTION mlaa.tg_screen_action_line_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'screen_action_line.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.screen_action_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.screen_action_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'screen_action_line.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_screen_action_line__line_id BEFORE INSERT ON mlaa.screen_action_line FOR EACH ROW EXECUTE FUNCTION mlaa.tg_screen_action_line_line_id();

-- LE-72 입력 검증 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.screen_validation_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    validation_no text NOT NULL CHECK (char_length(validation_no) BETWEEN 1 AND 20),
    item_no text CHECK (char_length(item_no) BETWEEN 1 AND 20),
    rule text NOT NULL CHECK (char_length(rule) BETWEEN 1 AND 4000),
    message text CHECK (char_length(message) BETWEEN 1 AND 4000),
    when_text text CHECK (char_length(when_text) BETWEEN 1 AND 50),
    CONSTRAINT pk_screen_validation_line PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_screen_validation_line__validation_no UNIQUE (rec_id, ver, validation_no)
);
COMMENT ON TABLE mlaa.screen_validation_line IS '입력 검증 [LE-72]';
COMMENT ON COLUMN mlaa.screen_validation_line.rec_id IS '줄의 화면 설계서';
COMMENT ON COLUMN mlaa.screen_validation_line.ver IS '줄의 화면 설계서 버전';
COMMENT ON COLUMN mlaa.screen_validation_line.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.screen_validation_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.screen_validation_line.validation_no IS '입력 검증 번호 [DI-517]';
COMMENT ON COLUMN mlaa.screen_validation_line.item_no IS '검증 대상 항목 번호 [DI-518]';
COMMENT ON COLUMN mlaa.screen_validation_line.rule IS '검증 규칙 [DI-519]';
COMMENT ON COLUMN mlaa.screen_validation_line.message IS '실패 문구 [DI-520]';
COMMENT ON COLUMN mlaa.screen_validation_line.when_text IS '검증 시점 [DI-1401]';

ALTER TABLE mlaa.screen_validation_line ADD CONSTRAINT fk_screen_validation_line__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 화면 설계서 버전이 줄을 가진다
ALTER TABLE mlaa.screen_validation_line ADD CONSTRAINT fk_screen_validation_line__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.screen_validation_line TO mlaa_app;
GRANT SELECT ON mlaa.screen_validation_line TO mlaa_maintenance;
ALTER TABLE mlaa.screen_validation_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.screen_validation_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.screen_validation_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(다른 줄 표와 같은 규칙)
CREATE FUNCTION mlaa.tg_screen_validation_line_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'screen_validation_line.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.screen_validation_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.screen_validation_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'screen_validation_line.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_screen_validation_line__line_id BEFORE INSERT ON mlaa.screen_validation_line FOR EACH ROW EXECUTE FUNCTION mlaa.tg_screen_validation_line_line_id();

-- LE-73 권한별 차이 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.screen_role_diff_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    role text NOT NULL CHECK (char_length(role) BETWEEN 1 AND 200),
    target text CHECK (char_length(target) BETWEEN 1 AND 4000),
    allowed boolean,
    CONSTRAINT pk_screen_role_diff_line PRIMARY KEY (rec_id, ver, no)
);
COMMENT ON TABLE mlaa.screen_role_diff_line IS '권한별 차이 [LE-73]';
COMMENT ON COLUMN mlaa.screen_role_diff_line.rec_id IS '줄의 화면 설계서';
COMMENT ON COLUMN mlaa.screen_role_diff_line.ver IS '줄의 화면 설계서 버전';
COMMENT ON COLUMN mlaa.screen_role_diff_line.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.screen_role_diff_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.screen_role_diff_line.role IS '차이 역할 [DI-521]';
COMMENT ON COLUMN mlaa.screen_role_diff_line.target IS '차이 대상 [DI-522]';
COMMENT ON COLUMN mlaa.screen_role_diff_line.allowed IS '역할에 허용 [DI-523]';

ALTER TABLE mlaa.screen_role_diff_line ADD CONSTRAINT fk_screen_role_diff_line__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 화면 설계서 버전이 줄을 가진다
ALTER TABLE mlaa.screen_role_diff_line ADD CONSTRAINT fk_screen_role_diff_line__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.screen_role_diff_line TO mlaa_app;
GRANT SELECT ON mlaa.screen_role_diff_line TO mlaa_maintenance;
ALTER TABLE mlaa.screen_role_diff_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.screen_role_diff_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.screen_role_diff_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(다른 줄 표와 같은 규칙)
CREATE FUNCTION mlaa.tg_screen_role_diff_line_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'screen_role_diff_line.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.screen_role_diff_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.screen_role_diff_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'screen_role_diff_line.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_screen_role_diff_line__line_id BEFORE INSERT ON mlaa.screen_role_diff_line FOR EACH ROW EXECUTE FUNCTION mlaa.tg_screen_role_diff_line_line_id();

-- LE-74 상태 문구 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.screen_state_text_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    state text NOT NULL CHECK (char_length(state) BETWEEN 1 AND 50),
    text text CHECK (char_length(text) BETWEEN 1 AND 4000),
    next_action text CHECK (char_length(next_action) BETWEEN 1 AND 4000),
    CONSTRAINT pk_screen_state_text_line PRIMARY KEY (rec_id, ver, no)
);
COMMENT ON TABLE mlaa.screen_state_text_line IS '상태 문구 [LE-74]';
COMMENT ON COLUMN mlaa.screen_state_text_line.rec_id IS '줄의 화면 설계서';
COMMENT ON COLUMN mlaa.screen_state_text_line.ver IS '줄의 화면 설계서 버전';
COMMENT ON COLUMN mlaa.screen_state_text_line.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.screen_state_text_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.screen_state_text_line.state IS '화면 상태 종류 [DI-524]';
COMMENT ON COLUMN mlaa.screen_state_text_line.text IS '상태 문구 [DI-525]';
COMMENT ON COLUMN mlaa.screen_state_text_line.next_action IS '다음 행동 [DI-526]';

ALTER TABLE mlaa.screen_state_text_line ADD CONSTRAINT fk_screen_state_text_line__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 화면 설계서 버전이 줄을 가진다
ALTER TABLE mlaa.screen_state_text_line ADD CONSTRAINT fk_screen_state_text_line__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- 버전의 줄은 넣기만 한다(고치기 · 지우기 권한 없음)
GRANT SELECT, INSERT ON mlaa.screen_state_text_line TO mlaa_app;
GRANT SELECT ON mlaa.screen_state_text_line TO mlaa_maintenance;
ALTER TABLE mlaa.screen_state_text_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.screen_state_text_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.screen_state_text_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 줄 ID는 기록의 다음 줄 ID에서 받는다 — 한 번도 쓰지 않은 빈 번호를 받지 않는다(다른 줄 표와 같은 규칙)
CREATE FUNCTION mlaa.tg_screen_state_text_line_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'screen_state_text_line.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.screen_state_text_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.screen_state_text_line WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'screen_state_text_line.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_screen_state_text_line__line_id BEFORE INSERT ON mlaa.screen_state_text_line FOR EACH ROW EXECUTE FUNCTION mlaa.tg_screen_state_text_line_line_id();
