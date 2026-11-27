-- 물결 2-가(기획 · 요구 + 데이터 설계) — 논리 설계 5.5판에서 생성(gen_wave2a.py). 손으로 고치지 않는다: 고칠 것은 생성기 · 손 SQL(hand-wave2a-pre.sql · hand-wave2a.sql) · 논리 모델에서.
-- 새 테이블 17 · 물결 0 · 1 표에 닿는 고침 5(맨 앞)
SET search_path = mlaa, public;

-- ---------------------------------------------------------------- 물결 0 · 1 표에 닿는 고침(hand-wave2a-pre.sql)
-- 물결 0 · 1 표에 닿는 고침 다섯(V1 ~ V3은 그대로 두고 여기서 더하고 바꾼다)
-- ① 승인 기록 — 승인한 테이블 구성(테이블 승인은 테이블 구성 전체 승인이다. 승인본 계산의 셋째 길이 읽는다). 외래 키는 아래 「외래 키」 절에서 건다
ALTER TABLE mlaa.approval ADD COLUMN tcmp_id uuid;
COMMENT ON COLUMN mlaa.approval.tcmp_id IS '승인한 테이블 구성 — 대상 종류가 테이블 구성일 때만';

-- ② 추적 링크 — 출발 칸(칸이 가리켜서 생긴 연결이면 그 칸의 이름, 사람이 이은 연결은 빔)
ALTER TABLE mlaa.trace_link ADD COLUMN from_field text CHECK (char_length(from_field) <= 500);
COMMENT ON COLUMN mlaa.trace_link.from_field IS '출발 칸 — 칸이 가리켜서 생긴 연결(칸 참조)일 때 그 칸의 이름';

-- ③ · ④ 추적 링크 — 출발 줄 ID · 상대 줄 ID의 형을 글에서 정수로(줄 ID는 기록 안에서 하나의 차례인 정수다). 값이 숫자가 아닌 줄이 있으면 여기서 멈춘다(조용히 비우지 않는다)
-- 변경 파일용 계정(표의 주인)도 행 단위 격리를 받아 조직 맥락 없이는 0줄을 본다 — 점검하는 동안만 강제를 풀고, 형을 바꾼 뒤 다시 건다(변경 파일 하나가 한 트랜잭션이라 중간에 멈추면 함께 되돌려진다)
ALTER TABLE mlaa.trace_link NO FORCE ROW LEVEL SECURITY;
DO $do$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM mlaa.trace_link WHERE from_item !~ '^[0-9]+$' OR to_item !~ '^[0-9]+$';
  IF n > 0 THEN
    RAISE EXCEPTION '추적 링크의 출발 줄 · 상대 줄에 숫자가 아닌 값이 % 줄 있습니다 — 줄 ID(정수)로 옮기거나 비운 뒤 다시 적용하십시오', n;
  END IF;
END $do$;
ALTER TABLE mlaa.trace_link DROP CONSTRAINT trace_link_from_item_check;
ALTER TABLE mlaa.trace_link DROP CONSTRAINT trace_link_to_item_check;
ALTER TABLE mlaa.trace_link ALTER COLUMN from_item TYPE integer USING from_item::integer;
ALTER TABLE mlaa.trace_link ALTER COLUMN to_item TYPE integer USING to_item::integer;
ALTER TABLE mlaa.trace_link ADD CONSTRAINT trace_link_from_item_check CHECK (from_item >= 0);
ALTER TABLE mlaa.trace_link ADD CONSTRAINT trace_link_to_item_check CHECK (to_item >= 0);
ALTER TABLE mlaa.trace_link FORCE ROW LEVEL SECURITY;
COMMENT ON COLUMN mlaa.trace_link.from_item IS '출발 줄 ID — 출발 기록 안의 줄 하나가 가리킬 때 그 줄의 바뀌지 않는 ID(사람이 읽는 표시 번호가 아님)';
COMMENT ON COLUMN mlaa.trace_link.to_item IS '상대 줄 ID — 상대 기록 안의 줄 하나를 가리킬 때 그 줄의 바뀌지 않는 ID(사람이 읽는 표시 번호가 아님)';

-- ⑤ 기록 — 다음 줄 ID(기록 안의 모든 딸린 줄이 한 차례를 나눠 쓴다. 올리기만 한다)
ALTER TABLE mlaa.record ADD COLUMN line_seq integer DEFAULT 1 CHECK (line_seq >= 0);
COMMENT ON COLUMN mlaa.record.line_seq IS '다음 줄 ID — 줄을 넣을 때마다 올리고 내리지 않는다';
GRANT UPDATE (line_seq) ON mlaa.record TO mlaa_app;
CREATE FUNCTION mlaa.tg_record_line_seq_up() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.line_seq IS DISTINCT FROM OLD.line_seq AND (NEW.line_seq IS NULL OR NEW.line_seq < coalesce(OLD.line_seq, 0)) THEN
    RAISE EXCEPTION 'record.line_seq: 다음 줄 ID는 내리지 못합니다' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_record__line_seq_up BEFORE UPDATE ON mlaa.record FOR EACH ROW EXECUTE FUNCTION mlaa.tg_record_line_seq_up();

-- LE-28 수용 기준 항목 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.acceptance_criterion (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    text text NOT NULL CHECK (char_length(text) <= 20000),
    line_no text NOT NULL CHECK (char_length(line_no) <= 500),
    line_kind text NOT NULL CHECK (line_kind IN ('수용 기준', '업무 규칙', '설계 결정', '추적 연결', '메모')),
    release text NOT NULL CHECK (release IN ('R1', 'R2', '나중', '제외')),
    moscow text NOT NULL CHECK (moscow IN ('필수', '권장', '선택', '제외')),
    cleanup text NOT NULL CHECK (cleanup IN ('정리됨', '정리 전')),
    release_reason text CHECK (char_length(release_reason) <= 20000),
    moscow_reason text CHECK (char_length(moscow_reason) <= 20000),
    CONSTRAINT pk_acceptance_criterion PRIMARY KEY (rec_id, ver, no)
);
COMMENT ON COLUMN mlaa.acceptance_criterion.rec_id IS '항목의 요구 [DI-163]';
COMMENT ON COLUMN mlaa.acceptance_criterion.ver IS '항목의 요구 버전 [DI-164]';
COMMENT ON COLUMN mlaa.acceptance_criterion.no IS '수용 기준 항목 ID [DI-165]';
COMMENT ON COLUMN mlaa.acceptance_criterion.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.acceptance_criterion.text IS '수용 기준 항목 본문 [DI-166]';
COMMENT ON COLUMN mlaa.acceptance_criterion.line_no IS '요구 ID 하위 번호 [DI-332]';
COMMENT ON COLUMN mlaa.acceptance_criterion.line_kind IS '요구 항목 구분 [DI-333]';
COMMENT ON COLUMN mlaa.acceptance_criterion.release IS '줄 릴리스 [DI-334]';
COMMENT ON COLUMN mlaa.acceptance_criterion.moscow IS '줄 MoSCoW 우선순위 [DI-335]';
COMMENT ON COLUMN mlaa.acceptance_criterion.cleanup IS '정리 상태 [DI-411]';
COMMENT ON COLUMN mlaa.acceptance_criterion.release_reason IS '릴리스 배정 이유 [DI-1308]';
COMMENT ON COLUMN mlaa.acceptance_criterion.moscow_reason IS '등급 판단 이유 [DI-1309]';

-- LE-77 테이블 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.data_table_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    lname text NOT NULL CHECK (char_length(lname) BETWEEN 1 AND 200),
    pname text CHECK (char_length(pname) <= 500),
    type text NOT NULL CHECK (type IN ('기본', '행위', '추적 링크', '이력', '코드')),
    super_id uuid,
    view text NOT NULL CHECK (view IN ('둘 다', '논리만', '물리만')),
    subject text CHECK (char_length(subject) BETWEEN 1 AND 200),
    store_id uuid,
    rows integer CHECK (rows >= 0),
    schema text CHECK (char_length(schema) <= 500),
    CONSTRAINT pk_data_table_version PRIMARY KEY (rec_id, ver)
);
COMMENT ON COLUMN mlaa.data_table_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.data_table_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.data_table_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.data_table_version.lname IS '테이블 논리 이름 [DI-538]';
COMMENT ON COLUMN mlaa.data_table_version.pname IS '테이블 물리 이름 [DI-539]';
COMMENT ON COLUMN mlaa.data_table_version.type IS '테이블 유형 [DI-540]';
COMMENT ON COLUMN mlaa.data_table_version.super_id IS '상위 유형 테이블 [DI-541]';
COMMENT ON COLUMN mlaa.data_table_version.view IS '테이블 표시 [DI-542]';
COMMENT ON COLUMN mlaa.data_table_version.subject IS '테이블 주제 영역 [DI-543]';
COMMENT ON COLUMN mlaa.data_table_version.store_id IS '저장 위치 [DI-544]';
COMMENT ON COLUMN mlaa.data_table_version.rows IS '예상 건수 [DI-545]';
COMMENT ON COLUMN mlaa.data_table_version.schema IS '스키마 이름 [DI-1117]';

-- LE-78 컬럼 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.data_column_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    table_id uuid NOT NULL,
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    lname text NOT NULL CHECK (char_length(lname) BETWEEN 1 AND 200),
    pname text CHECK (char_length(pname) <= 500),
    ldomain text CHECK (char_length(ldomain) <= 500),
    ptype text CHECK (char_length(ptype) <= 500),
    len text CHECK (char_length(len) <= 500),
    is_not_null boolean NOT NULL,
    default_value text CHECK (char_length(default_value) <= 500),
    fk_id uuid,
    range text CHECK (char_length(range) <= 20000),
    pii boolean NOT NULL,
    enc boolean NOT NULL,
    view text NOT NULL CHECK (view IN ('둘 다', '논리만', '물리만')),
    purge_mode text CHECK (purge_mode IN ('행 삭제', '값 비움', '명시적 파기 상태', '표지 값', '파기 대상 아님')),
    purge_marker text CHECK (char_length(purge_marker) <= 500),
    avg_len integer CHECK (avg_len >= 0),
    CONSTRAINT pk_data_column_version PRIMARY KEY (rec_id, ver)
);
COMMENT ON COLUMN mlaa.data_column_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.data_column_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.data_column_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.data_column_version.table_id IS '컬럼의 테이블 [DI-548]';
COMMENT ON COLUMN mlaa.data_column_version.sort_order IS '컬럼 순서 [DI-549]';
COMMENT ON COLUMN mlaa.data_column_version.lname IS '컬럼 논리 이름 [DI-550]';
COMMENT ON COLUMN mlaa.data_column_version.pname IS '컬럼 물리 이름 [DI-551]';
COMMENT ON COLUMN mlaa.data_column_version.ldomain IS '논리 자료형 [DI-552]';
COMMENT ON COLUMN mlaa.data_column_version.ptype IS '물리 데이터 타입 [DI-553]';
COMMENT ON COLUMN mlaa.data_column_version.len IS '컬럼 길이 [DI-554]';
COMMENT ON COLUMN mlaa.data_column_version.is_not_null IS '컬럼 필수 [DI-555]';
COMMENT ON COLUMN mlaa.data_column_version.default_value IS '컬럼 기본값 [DI-556]';
COMMENT ON COLUMN mlaa.data_column_version.fk_id IS 'FK 참조 컬럼 [DI-558]';
COMMENT ON COLUMN mlaa.data_column_version.range IS '허용 범위 [DI-561]';
COMMENT ON COLUMN mlaa.data_column_version.pii IS '개인정보 여부 [DI-562]';
COMMENT ON COLUMN mlaa.data_column_version.enc IS '암호화 여부 [DI-563]';
COMMENT ON COLUMN mlaa.data_column_version.view IS '컬럼 표시 [DI-564]';
COMMENT ON COLUMN mlaa.data_column_version.purge_mode IS '컬럼 파기 방식 [DI-1269]';
COMMENT ON COLUMN mlaa.data_column_version.purge_marker IS '파기 표지 값 [DI-1270]';
COMMENT ON COLUMN mlaa.data_column_version.avg_len IS '컬럼 평균 길이 [DI-1361]';

-- LE-79 테이블 관계 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.table_relation_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    parent_id uuid NOT NULL,
    child_id uuid NOT NULL,
    card text NOT NULL CHECK (card IN ('1:1', '1:N')),
    optional boolean NOT NULL,
    ident boolean NOT NULL,
    on_delete text CHECK (on_delete IN ('막음', '연쇄 삭제', 'NULL로', '기본값으로', '지정 없음')),
    db_on_delete text CHECK (db_on_delete IN ('막음', '연쇄 삭제', 'NULL로', '기본값으로', '지정 없음')),
    defer_mode text NOT NULL CHECK (defer_mode IN ('지연 불가', '지연 가능·기본 즉시', '지연 가능·기본 트랜잭션 끝')),
    CONSTRAINT pk_table_relation_version PRIMARY KEY (rec_id, ver),
    CONSTRAINT uq_table_relation_version__org_key UNIQUE (org_id, rec_id, ver)
);
COMMENT ON COLUMN mlaa.table_relation_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.table_relation_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.table_relation_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.table_relation_version.parent_id IS '부모 테이블 [DI-565]';
COMMENT ON COLUMN mlaa.table_relation_version.child_id IS '자식 테이블 [DI-566]';
COMMENT ON COLUMN mlaa.table_relation_version.card IS '카디널리티 [DI-567]';
COMMENT ON COLUMN mlaa.table_relation_version.optional IS '부모 쪽 선택성 [DI-568]';
COMMENT ON COLUMN mlaa.table_relation_version.ident IS '식별 관계 여부 [DI-569]';
COMMENT ON COLUMN mlaa.table_relation_version.on_delete IS '부모 삭제 처리 [DI-1267]';
COMMENT ON COLUMN mlaa.table_relation_version.db_on_delete IS 'DB 삭제 제약 [DI-1268]';
COMMENT ON COLUMN mlaa.table_relation_version.defer_mode IS '지연 검사 [DI-1346]';

-- LE-172 관계 컬럼 짝 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.table_relation_column (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    org_id uuid NOT NULL,
    child_id uuid NOT NULL,
    parent_id uuid NOT NULL,
    CONSTRAINT pk_table_relation_column PRIMARY KEY (rec_id, ver, sort_order)
);
COMMENT ON COLUMN mlaa.table_relation_column.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.table_relation_column.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.table_relation_column.sort_order IS '컬럼 짝 순서 [DI-1327]';
COMMENT ON COLUMN mlaa.table_relation_column.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.table_relation_column.child_id IS '자식 쪽 컬럼 [DI-1328]';
COMMENT ON COLUMN mlaa.table_relation_column.parent_id IS '부모 쪽 컬럼 [DI-1329]';

-- LE-80 색인 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.data_index_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    table_id uuid NOT NULL,
    is_unique boolean NOT NULL,
    queries text CHECK (char_length(queries) <= 20000),
    purpose text CHECK (purpose IN ('조회 성능', '유일성·무결성', '외래 키 지원', '기타')),
    CONSTRAINT pk_data_index_version PRIMARY KEY (rec_id, ver),
    CONSTRAINT uq_data_index_version__org_key UNIQUE (org_id, rec_id, ver)
);
COMMENT ON COLUMN mlaa.data_index_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.data_index_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.data_index_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.data_index_version.table_id IS '색인의 테이블 [DI-570]';
COMMENT ON COLUMN mlaa.data_index_version.is_unique IS '색인 유일 여부 [DI-571]';
COMMENT ON COLUMN mlaa.data_index_version.queries IS '색인 근거 설명 [DI-572]';
COMMENT ON COLUMN mlaa.data_index_version.purpose IS '색인 목적 [DI-1271]';

-- LE-81 색인 컬럼 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.data_index_column (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    org_id uuid NOT NULL,
    col_id uuid NOT NULL,
    CONSTRAINT pk_data_index_column PRIMARY KEY (rec_id, ver, sort_order)
);
COMMENT ON COLUMN mlaa.data_index_column.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.data_index_column.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.data_index_column.sort_order IS '색인 컬럼 순서 [DI-573]';
COMMENT ON COLUMN mlaa.data_index_column.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.data_index_column.col_id IS '색인 컬럼 [DI-574]';

-- LE-170 테이블 제약 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.table_constraint_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    table_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('기본 키', '유일 키', 'CHECK')),
    pname text CHECK (char_length(pname) <= 500),
    expr text CHECK (char_length(expr) <= 20000),
    CONSTRAINT pk_table_constraint_version PRIMARY KEY (rec_id, ver),
    CONSTRAINT uq_table_constraint_version__org_key UNIQUE (org_id, rec_id, ver)
);
COMMENT ON COLUMN mlaa.table_constraint_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.table_constraint_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.table_constraint_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.table_constraint_version.table_id IS '제약의 테이블 [DI-1321]';
COMMENT ON COLUMN mlaa.table_constraint_version.kind IS '제약 종류 [DI-1322]';
COMMENT ON COLUMN mlaa.table_constraint_version.pname IS '제약 물리 이름 [DI-1323]';
COMMENT ON COLUMN mlaa.table_constraint_version.expr IS 'CHECK 식 [DI-1324]';

-- LE-171 제약 컬럼 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.table_constraint_column (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    org_id uuid NOT NULL,
    col_id uuid NOT NULL,
    CONSTRAINT pk_table_constraint_column PRIMARY KEY (rec_id, ver, sort_order)
);
COMMENT ON COLUMN mlaa.table_constraint_column.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.table_constraint_column.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.table_constraint_column.sort_order IS '제약 컬럼 순서 [DI-1325]';
COMMENT ON COLUMN mlaa.table_constraint_column.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.table_constraint_column.col_id IS '제약 컬럼 [DI-1326]';

-- LE-158 용량 산정 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.capacity_estimate_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    base_at timestamptz NOT NULL,
    period integer NOT NULL CHECK (period >= 0),
    period_unit text NOT NULL CHECK (period_unit IN ('일', '월', '년')),
    scenario text CHECK (char_length(scenario) <= 500),
    store_id uuid NOT NULL,
    calc_ver text NOT NULL CHECK (char_length(calc_ver) <= 500),
    page_size integer CHECK (page_size >= 0),
    fillfactor integer CHECK (fillfactor >= 0),
    index_mode text NOT NULL CHECK (index_mode IN ('줄마다 적음', '포함 안 함')),
    index_excl_reason text CHECK (char_length(index_excl_reason) <= 20000),
    scope_schema text CHECK (char_length(scope_schema) <= 500),
    scope_kind text NOT NULL CHECK (scope_kind IN ('전체', '고른 목록')),
    CONSTRAINT pk_capacity_estimate_version PRIMARY KEY (rec_id, ver),
    CONSTRAINT uq_capacity_estimate_version__org_key UNIQUE (org_id, rec_id, ver)
);
COMMENT ON COLUMN mlaa.capacity_estimate_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.capacity_estimate_version.base_at IS '산정 기준 시점 [DI-1126]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.period IS '산정 기간 [DI-1127]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.period_unit IS '산정 기간 단위 [DI-1128]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.scenario IS '산정 시나리오 [DI-1129]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.store_id IS '산정 대상 저장 위치 [DI-1130]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.calc_ver IS '산정 계산 방식 버전 [DI-1131]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.page_size IS '페이지 크기 [DI-1132]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.fillfactor IS '채움률 [DI-1133]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.index_mode IS '색인 포함 방식 [DI-1134]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.index_excl_reason IS '색인 제외 이유 [DI-1155]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.scope_schema IS '산정 범위 스키마 [DI-1200]';
COMMENT ON COLUMN mlaa.capacity_estimate_version.scope_kind IS '산정 범위 종류 [DI-1201]';

-- LE-159 용량 산정 줄 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.capacity_estimate_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    table_id uuid NOT NULL,
    org_id uuid NOT NULL,
    table_ver integer NOT NULL CHECK (table_ver >= 1),
    growth integer CHECK (growth >= 0),
    growth_unit text CHECK (growth_unit IN ('일', '월', '년')),
    retention text CHECK (char_length(retention) <= 500),
    delete_mode text CHECK (char_length(delete_mode) <= 500),
    row_size integer CHECK (row_size >= 0),
    row_kind text NOT NULL CHECK (row_kind IN ('실측', '가정', '계산', '미정')),
    row_basis text CHECK (char_length(row_basis) <= 20000),
    measure_method text CHECK (char_length(measure_method) <= 20000),
    measured_at timestamptz,
    index_size integer CHECK (index_size >= 0),
    toast boolean,
    scope text NOT NULL CHECK (scope IN ('포함', '제외')),
    excl_reason text CHECK (char_length(excl_reason) <= 20000),
    tcmp_id uuid,
    CONSTRAINT pk_capacity_estimate_line PRIMARY KEY (rec_id, ver, table_id)
);
COMMENT ON COLUMN mlaa.capacity_estimate_line.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.table_id IS '산정 테이블 [DI-1135]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.capacity_estimate_line.table_ver IS '산정 테이블 버전 [DI-1136]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.growth IS '기간당 증가 건수 [DI-1137]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.growth_unit IS '증가 단위 [DI-1138]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.retention IS '보관 가정 [DI-1139]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.delete_mode IS '삭제 방식 [DI-1140]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.row_size IS '평균 행 크기 [DI-1141]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.row_kind IS '행 크기 구분 [DI-1142]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.row_basis IS '행 크기 근거 [DI-1143]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.measure_method IS '측정 방법 [DI-1144]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.measured_at IS '측정 일시 [DI-1145]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.index_size IS '색인 크기 [DI-1146]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.toast IS 'TOAST 포함 [DI-1147]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.scope IS '산정 범위 구분 [DI-1153]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.excl_reason IS '산정 제외 이유 [DI-1154]';
COMMENT ON COLUMN mlaa.capacity_estimate_line.tcmp_id IS '산정 테이블 구성 [DI-1343]';

-- LE-83 전환 대응 줄 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.migration_mapping_line (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    src_table text CHECK (char_length(src_table) <= 500),
    src_col text CHECK (char_length(src_col) <= 500),
    tgt_col_id uuid,
    rule text CHECK (char_length(rule) <= 20000),
    default_value text CHECK (char_length(default_value) <= 500),
    src_colref_id uuid,
    src_colref_ver integer CHECK (src_colref_ver >= 1),
    tgt_col_ver integer CHECK (tgt_col_ver >= 1),
    kind text NOT NULL CHECK (kind IN ('옮김', '제외')),
    excl_reason text CHECK (char_length(excl_reason) <= 20000),
    CONSTRAINT pk_migration_mapping_line PRIMARY KEY (rec_id, ver, no)
);
COMMENT ON COLUMN mlaa.migration_mapping_line.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.migration_mapping_line.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.migration_mapping_line.no IS '대응 줄 순번 [DI-580]';
COMMENT ON COLUMN mlaa.migration_mapping_line.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.migration_mapping_line.src_table IS '원천 테이블 이름 [DI-581]';
COMMENT ON COLUMN mlaa.migration_mapping_line.src_col IS '원천 컬럼 이름 [DI-582]';
COMMENT ON COLUMN mlaa.migration_mapping_line.tgt_col_id IS '대상 컬럼 [DI-583]';
COMMENT ON COLUMN mlaa.migration_mapping_line.rule IS '변환 규칙 [DI-584]';
COMMENT ON COLUMN mlaa.migration_mapping_line.default_value IS '대응 기본값 [DI-585]';
COMMENT ON COLUMN mlaa.migration_mapping_line.src_colref_id IS '원천 컬럼 [DI-1119]';
COMMENT ON COLUMN mlaa.migration_mapping_line.src_colref_ver IS '원천 컬럼 버전 [DI-1120]';
COMMENT ON COLUMN mlaa.migration_mapping_line.tgt_col_ver IS '대상 컬럼 버전 [DI-1121]';
COMMENT ON COLUMN mlaa.migration_mapping_line.kind IS '대응 구분 [DI-1122]';
COMMENT ON COLUMN mlaa.migration_mapping_line.excl_reason IS '제외 이유 [DI-1123]';

-- LE-125 지표 측정 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.kpi_measurement (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    kpi_id uuid NOT NULL,
    value text NOT NULL CHECK (char_length(value) <= 500),
    date date NOT NULL,
    by_id uuid NOT NULL,
    CONSTRAINT pk_kpi_measurement PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.kpi_measurement.id IS '측정 ID [DI-825]';
COMMENT ON COLUMN mlaa.kpi_measurement.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.kpi_measurement.kpi_id IS '측정의 지표 [DI-826]';
COMMENT ON COLUMN mlaa.kpi_measurement.value IS '측정값 [DI-827]';
COMMENT ON COLUMN mlaa.kpi_measurement.date IS '잰 날짜 [DI-828]';
COMMENT ON COLUMN mlaa.kpi_measurement.by_id IS '측정 적은 계정 [DI-829]';

-- LE-164 API 밖 사용처 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.outside_use (
    table_id uuid NOT NULL,
    no integer NOT NULL CHECK (no >= 0),
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    kind text NOT NULL CHECK (kind IN ('배치·예약 작업', '외부 연계 적재', 'DB 트리거·프로시저', '운영 수동 작업', '다른 프로그램')),
    op text NOT NULL CHECK (char_length(op) <= 500),
    state text NOT NULL CHECK (state IN ('확인함', '조사 안 됨')),
    basis text CHECK (char_length(basis) <= 20000),
    ref_id uuid,
    removed boolean,
    change_class text NOT NULL CHECK (change_class IN ('보완', '미확인 해소', '사실 바뀜', '확인 필요')),
    by_id uuid NOT NULL,
    at timestamptz NOT NULL,
    CONSTRAINT pk_outside_use PRIMARY KEY (table_id, no, ver)
);
COMMENT ON COLUMN mlaa.outside_use.table_id IS '사용처의 테이블 [DI-1294]';
COMMENT ON COLUMN mlaa.outside_use.no IS '사용처 번호 [DI-1241]';
COMMENT ON COLUMN mlaa.outside_use.ver IS '사용처 변경 번호 [DI-1295]';
COMMENT ON COLUMN mlaa.outside_use.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.outside_use.name IS 'API 밖 사용처 이름 [DI-1242]';
COMMENT ON COLUMN mlaa.outside_use.kind IS 'API 밖 사용처 종류 [DI-1243]';
COMMENT ON COLUMN mlaa.outside_use.op IS 'API 밖 사용처 작업 종류 [DI-1244]';
COMMENT ON COLUMN mlaa.outside_use.state IS 'API 밖 사용처 조사 상태 [DI-1245]';
COMMENT ON COLUMN mlaa.outside_use.basis IS 'API 밖 사용처 근거 [DI-1246]';
COMMENT ON COLUMN mlaa.outside_use.ref_id IS 'API 밖 사용처 이어진 기록 [DI-1247]';
COMMENT ON COLUMN mlaa.outside_use.removed IS '사용처 삭제 표시 [DI-1296]';
COMMENT ON COLUMN mlaa.outside_use.change_class IS '사용처 변경 분류 [DI-1297]';
COMMENT ON COLUMN mlaa.outside_use.by_id IS '사용처 변경자 [DI-1298]';
COMMENT ON COLUMN mlaa.outside_use.at IS '사용처 변경 시각 [DI-1299]';

-- LE-169 API 밖 쓰기 조사 결론 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.outside_write_finding (
    table_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    outside_write text NOT NULL CHECK (outside_write IN ('미확인', '없음(확인함)', '있음')),
    ow_basis text CHECK (char_length(ow_basis) <= 20000),
    change_class text NOT NULL CHECK (change_class IN ('보완', '미확인 해소', '사실 바뀜', '확인 필요')),
    by_id uuid NOT NULL,
    at timestamptz NOT NULL,
    CONSTRAINT pk_outside_write_finding PRIMARY KEY (table_id, ver)
);
COMMENT ON COLUMN mlaa.outside_write_finding.table_id IS '조사 결론의 테이블 [DI-1300]';
COMMENT ON COLUMN mlaa.outside_write_finding.ver IS '조사 결론 변경 번호 [DI-1301]';
COMMENT ON COLUMN mlaa.outside_write_finding.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.outside_write_finding.outside_write IS 'API 밖 쓰기 [DI-1085]';
COMMENT ON COLUMN mlaa.outside_write_finding.ow_basis IS 'API 밖 쓰기 확인 근거 [DI-1086]';
COMMENT ON COLUMN mlaa.outside_write_finding.change_class IS '조사 결론 변경 분류 [DI-1302]';
COMMENT ON COLUMN mlaa.outside_write_finding.by_id IS '조사 결론 변경자 [DI-1303]';
COMMENT ON COLUMN mlaa.outside_write_finding.at IS '조사 결론 변경 시각 [DI-1304]';

-- LE-173 테이블 구성 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.table_composition (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    table_id uuid NOT NULL,
    table_ver integer NOT NULL CHECK (table_ver >= 1),
    hash bytea NOT NULL CHECK (octet_length(hash) = 32),
    rule text NOT NULL CHECK (char_length(rule) <= 500),
    CONSTRAINT pk_table_composition PRIMARY KEY (id),
    CONSTRAINT uq_table_composition__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.table_composition.id IS '테이블 구성 ID [DI-1331]';
COMMENT ON COLUMN mlaa.table_composition.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.table_composition.table_id IS '구성의 테이블 [DI-1332]';
COMMENT ON COLUMN mlaa.table_composition.table_ver IS '구성의 테이블 버전 [DI-1333]';
COMMENT ON COLUMN mlaa.table_composition.hash IS '구성 해시 [DI-1334]';
COMMENT ON COLUMN mlaa.table_composition.rule IS '구성 해시 규칙 버전 [DI-1335]';

-- LE-174 구성 줄 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.table_composition_member (
    cmp_id uuid NOT NULL,
    rec_id uuid NOT NULL,
    org_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    ref boolean NOT NULL,
    CONSTRAINT pk_table_composition_member PRIMARY KEY (cmp_id, rec_id)
);
COMMENT ON COLUMN mlaa.table_composition_member.cmp_id IS '구성 줄의 구성 [DI-1336]';
COMMENT ON COLUMN mlaa.table_composition_member.rec_id IS '구성원 기록 [DI-1337]';
COMMENT ON COLUMN mlaa.table_composition_member.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.table_composition_member.ver IS '구성원 버전 [DI-1338]';
COMMENT ON COLUMN mlaa.table_composition_member.ref IS '참조로만 든 줄 [DI-1339]';

-- ---------------------------------------------------------------- 외래 키(물결 0 · 1 표가 새 표를 가리키는 것도 여기)
ALTER TABLE mlaa.approval ADD CONSTRAINT fk_approval__table_composition_5 FOREIGN KEY (org_id, tcmp_id) REFERENCES mlaa.table_composition (org_id, id);  -- REL-383 승인 기록이 승인한 테이블 구성
ALTER TABLE mlaa.acceptance_criterion ADD CONSTRAINT fk_acceptance_criterion__organization_1 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.data_table_version ADD CONSTRAINT fk_data_table_version__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-099 기록 버전의 하위 유형 — 테이블
ALTER TABLE mlaa.data_table_version ADD CONSTRAINT fk_data_table_version__record_2 FOREIGN KEY (org_id, super_id) REFERENCES mlaa.record (org_id, id);  -- REL-208 테이블 버전의 상위 유형 테이블
ALTER TABLE mlaa.data_table_version ADD CONSTRAINT fk_data_table_version__record_3 FOREIGN KEY (org_id, store_id) REFERENCES mlaa.record (org_id, id);  -- REL-209 테이블 버전의 저장 위치
ALTER TABLE mlaa.data_table_version ADD CONSTRAINT fk_data_table_version__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.data_column_version ADD CONSTRAINT fk_data_column_version__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-100 기록 버전의 하위 유형 — 컬럼
ALTER TABLE mlaa.data_column_version ADD CONSTRAINT fk_data_column_version__record_2 FOREIGN KEY (org_id, table_id) REFERENCES mlaa.record (org_id, id);  -- REL-210 컬럼 버전의 컬럼의 테이블
ALTER TABLE mlaa.data_column_version ADD CONSTRAINT fk_data_column_version__record_3 FOREIGN KEY (org_id, fk_id) REFERENCES mlaa.record (org_id, id);  -- REL-211 컬럼 버전의 FK 참조 컬럼
ALTER TABLE mlaa.data_column_version ADD CONSTRAINT fk_data_column_version__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.table_relation_version ADD CONSTRAINT fk_table_relation_version__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-101 기록 버전의 하위 유형 — 테이블 관계
ALTER TABLE mlaa.table_relation_version ADD CONSTRAINT fk_table_relation_version__record_2 FOREIGN KEY (org_id, parent_id) REFERENCES mlaa.record (org_id, id);  -- REL-213 테이블 관계 버전의 부모 테이블
ALTER TABLE mlaa.table_relation_version ADD CONSTRAINT fk_table_relation_version__record_3 FOREIGN KEY (org_id, child_id) REFERENCES mlaa.record (org_id, id);  -- REL-214 테이블 관계 버전의 자식 테이블
ALTER TABLE mlaa.table_relation_version ADD CONSTRAINT fk_table_relation_version__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.table_relation_column ADD CONSTRAINT fk_table_relation_column__table_relation_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.table_relation_version (org_id, rec_id, ver);  -- REL-377 테이블 관계 버전이 컬럼 짝을 가진다
ALTER TABLE mlaa.table_relation_column ADD CONSTRAINT fk_table_relation_column__record_2 FOREIGN KEY (org_id, child_id) REFERENCES mlaa.record (org_id, id);  -- REL-378 컬럼 짝의 자식 쪽 컬럼
ALTER TABLE mlaa.table_relation_column ADD CONSTRAINT fk_table_relation_column__record_3 FOREIGN KEY (org_id, parent_id) REFERENCES mlaa.record (org_id, id);  -- REL-379 컬럼 짝의 부모 쪽 컬럼
ALTER TABLE mlaa.table_relation_column ADD CONSTRAINT fk_table_relation_column__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.data_index_version ADD CONSTRAINT fk_data_index_version__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-102 기록 버전의 하위 유형 — 색인
ALTER TABLE mlaa.data_index_version ADD CONSTRAINT fk_data_index_version__record_2 FOREIGN KEY (org_id, table_id) REFERENCES mlaa.record (org_id, id);  -- REL-215 색인 버전의 색인의 테이블
ALTER TABLE mlaa.data_index_version ADD CONSTRAINT fk_data_index_version__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.data_index_column ADD CONSTRAINT fk_data_index_column__data_index_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.data_index_version (org_id, rec_id, ver);  -- REL-149 색인 버전이 색인 컬럼을(를) 가진다
ALTER TABLE mlaa.data_index_column ADD CONSTRAINT fk_data_index_column__record_2 FOREIGN KEY (org_id, col_id) REFERENCES mlaa.record (org_id, id);  -- REL-216 색인 컬럼의 색인 컬럼
ALTER TABLE mlaa.data_index_column ADD CONSTRAINT fk_data_index_column__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.table_constraint_version ADD CONSTRAINT fk_table_constraint_version__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-373 기록 버전의 하위 유형 — 테이블 제약
ALTER TABLE mlaa.table_constraint_version ADD CONSTRAINT fk_table_constraint_version__record_2 FOREIGN KEY (org_id, table_id) REFERENCES mlaa.record (org_id, id);  -- REL-374 테이블 제약이 걸린 테이블
ALTER TABLE mlaa.table_constraint_version ADD CONSTRAINT fk_table_constraint_version__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.table_constraint_column ADD CONSTRAINT fk_table_constraint_column__table_constraint_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.table_constraint_version (org_id, rec_id, ver);  -- REL-375 테이블 제약 버전이 제약 컬럼 줄을 가진다
ALTER TABLE mlaa.table_constraint_column ADD CONSTRAINT fk_table_constraint_column__record_2 FOREIGN KEY (org_id, col_id) REFERENCES mlaa.record (org_id, id);  -- REL-376 제약 컬럼이 컬럼을 가리킨다
ALTER TABLE mlaa.table_constraint_column ADD CONSTRAINT fk_table_constraint_column__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.capacity_estimate_version ADD CONSTRAINT fk_capacity_estimate_version__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-337 기록 버전의 하위 유형 — 용량 산정
ALTER TABLE mlaa.capacity_estimate_version ADD CONSTRAINT fk_capacity_estimate_version__record_2 FOREIGN KEY (org_id, store_id) REFERENCES mlaa.record (org_id, id);  -- REL-340 용량 산정 버전의 대상 저장 위치
ALTER TABLE mlaa.capacity_estimate_version ADD CONSTRAINT fk_capacity_estimate_version__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.capacity_estimate_line ADD CONSTRAINT fk_capacity_estimate_line__capacity_estimate_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.capacity_estimate_version (org_id, rec_id, ver);  -- REL-338 용량 산정 버전이 산정 줄을 가진다
ALTER TABLE mlaa.capacity_estimate_line ADD CONSTRAINT fk_capacity_estimate_line__record_version_2 FOREIGN KEY (org_id, table_id, table_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-339 산정 줄이 테이블(그때 버전)을 가리킨다 — 초기 건수는 그 버전의 예상 건수
ALTER TABLE mlaa.capacity_estimate_line ADD CONSTRAINT fk_capacity_estimate_line__table_composition_3 FOREIGN KEY (org_id, tcmp_id) REFERENCES mlaa.table_composition (org_id, id);  -- REL-386 산정 줄이 산정 때 테이블 구성을 가리킨다
ALTER TABLE mlaa.capacity_estimate_line ADD CONSTRAINT fk_capacity_estimate_line__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.migration_mapping_line ADD CONSTRAINT fk_migration_mapping_line__record_1 FOREIGN KEY (org_id, tgt_col_id) REFERENCES mlaa.record (org_id, id);  -- REL-219 전환 대응 줄의 대상 컬럼
ALTER TABLE mlaa.migration_mapping_line ADD CONSTRAINT fk_migration_mapping_line__record_version_2 FOREIGN KEY (org_id, src_colref_id, src_colref_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-348 전환 대응 줄이 원천 현행 컬럼(그때 버전)을 가리킨다
ALTER TABLE mlaa.migration_mapping_line ADD CONSTRAINT fk_migration_mapping_line__record_version_3 FOREIGN KEY (org_id, tgt_col_id, tgt_col_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-349 전환 대응 줄이 대상 컬럼(그때 버전)을 고정한다
ALTER TABLE mlaa.migration_mapping_line ADD CONSTRAINT fk_migration_mapping_line__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.kpi_measurement ADD CONSTRAINT fk_kpi_measurement__record_1 FOREIGN KEY (org_id, kpi_id) REFERENCES mlaa.record (org_id, id);  -- REL-257 지표 측정의 측정의 지표
ALTER TABLE mlaa.kpi_measurement ADD CONSTRAINT fk_kpi_measurement__account_2 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-258 지표 측정의 측정 적은 계정
ALTER TABLE mlaa.kpi_measurement ADD CONSTRAINT fk_kpi_measurement__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.outside_use ADD CONSTRAINT fk_outside_use__record_1 FOREIGN KEY (org_id, table_id) REFERENCES mlaa.record (org_id, id);  -- REL-360 API 밖 사용처가 테이블 기록을 가리킨다(테이블 버전이 아님 — 사용처 변경은 구조 버전을 올리지 않음)
ALTER TABLE mlaa.outside_use ADD CONSTRAINT fk_outside_use__record_2 FOREIGN KEY (org_id, ref_id) REFERENCES mlaa.record (org_id, id);  -- REL-361 API 밖 사용처가 그것을 적은 기록을 가리킨다(선택)
ALTER TABLE mlaa.outside_use ADD CONSTRAINT fk_outside_use__account_3 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-370 사용처 조사 변경을 한 계정
ALTER TABLE mlaa.outside_use ADD CONSTRAINT fk_outside_use__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.outside_write_finding ADD CONSTRAINT fk_outside_write_finding__record_1 FOREIGN KEY (org_id, table_id) REFERENCES mlaa.record (org_id, id);  -- REL-369 API 밖 쓰기 조사 결론이 테이블 기록을 가리킨다(구조 버전과 따로)
ALTER TABLE mlaa.outside_write_finding ADD CONSTRAINT fk_outside_write_finding__account_2 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-371 사용처 조사 변경을 한 계정
ALTER TABLE mlaa.outside_write_finding ADD CONSTRAINT fk_outside_write_finding__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.table_composition ADD CONSTRAINT fk_table_composition__record_version_1 FOREIGN KEY (org_id, table_id, table_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-380 테이블 구성이 테이블(그때 버전)을 가리킨다
ALTER TABLE mlaa.table_composition ADD CONSTRAINT fk_table_composition__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.table_composition_member ADD CONSTRAINT fk_table_composition_member__table_composition_1 FOREIGN KEY (org_id, cmp_id) REFERENCES mlaa.table_composition (org_id, id);  -- REL-381 테이블 구성이 구성 줄을 가진다
ALTER TABLE mlaa.table_composition_member ADD CONSTRAINT fk_table_composition_member__record_version_2 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-382 구성 줄이 구성원(그때 버전)을 가리킨다
ALTER TABLE mlaa.table_composition_member ADD CONSTRAINT fk_table_composition_member__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- ---------------------------------------------------------------- 색인(받치는 조회 정의를 옆에 적음)
CREATE INDEX ix_acceptance_criterion__org_id_release ON mlaa.acceptance_criterion (org_id, release);  -- 받치는 조회 4: Q-0023-01 · Q-0023-08 · Q-0047-01 · Q-0047-04
CREATE INDEX ix_acceptance_criterion__org_id_moscow ON mlaa.acceptance_criterion (org_id, moscow);  -- 받치는 조회 3: Q-0023-01 · Q-0023-08 · Q-0047-01
CREATE INDEX ix_data_table_version__org_id_view ON mlaa.data_table_version (org_id, view);  -- 받치는 조회 3: Q-0048-05 · Q-0048-06 · Q-0048-07
CREATE INDEX ix_data_table_version__org_id_store_id ON mlaa.data_table_version (org_id, store_id);  -- 받치는 조회 1: Q-0048-07
CREATE INDEX ix_data_column_version__org_id_fk_id ON mlaa.data_column_version (org_id, fk_id);  -- 받치는 조회 2: Q-0048-05 · Q-0048-07
CREATE INDEX ix_data_column_version__org_id_view ON mlaa.data_column_version (org_id, view);  -- 받치는 조회 1: Q-0048-05
CREATE INDEX ix_table_relation_column__org_id_child_id ON mlaa.table_relation_column (org_id, child_id);  -- 받치는 조회 2: Q-0048-05 · Q-0048-07
CREATE INDEX ix_table_constraint_version__org_id_kind ON mlaa.table_constraint_version (org_id, kind);  -- 받치는 조회 1: Q-0048-05
CREATE INDEX ix_capacity_estimate_line__org_id_table_ver ON mlaa.capacity_estimate_line (org_id, table_ver);  -- 받치는 조회 1: Q-0048-16
CREATE INDEX ix_capacity_estimate_line__org_id_tcmp_id ON mlaa.capacity_estimate_line (org_id, tcmp_id);  -- 받치는 조회 1: Q-0023-04
CREATE INDEX ix_migration_mapping_line__org_id_src_colref_ver ON mlaa.migration_mapping_line (org_id, src_colref_ver);  -- 받치는 조회 1: Q-0048-09
CREATE INDEX ix_migration_mapping_line__org_id_kind ON mlaa.migration_mapping_line (org_id, kind);  -- 받치는 조회 1: Q-0048-09
CREATE INDEX ix_outside_write_finding__org_id_outside_write ON mlaa.outside_write_finding (org_id, outside_write);  -- 받치는 조회 1: Q-0048-08

-- ---------------------------------------------------------------- 권한 · 행 단위 격리
GRANT SELECT, INSERT, UPDATE ON mlaa.acceptance_criterion TO mlaa_app;
GRANT SELECT ON mlaa.acceptance_criterion TO mlaa_maintenance;
ALTER TABLE mlaa.acceptance_criterion ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.acceptance_criterion FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.acceptance_criterion FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.data_table_version TO mlaa_app;
GRANT SELECT ON mlaa.data_table_version TO mlaa_maintenance;
ALTER TABLE mlaa.data_table_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_table_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.data_table_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.data_column_version TO mlaa_app;
GRANT SELECT ON mlaa.data_column_version TO mlaa_maintenance;
ALTER TABLE mlaa.data_column_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_column_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.data_column_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.table_relation_version TO mlaa_app;
GRANT SELECT ON mlaa.table_relation_version TO mlaa_maintenance;
ALTER TABLE mlaa.table_relation_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_relation_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.table_relation_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.table_relation_column TO mlaa_app;
GRANT SELECT ON mlaa.table_relation_column TO mlaa_maintenance;
ALTER TABLE mlaa.table_relation_column ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_relation_column FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.table_relation_column FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.data_index_version TO mlaa_app;
GRANT SELECT ON mlaa.data_index_version TO mlaa_maintenance;
ALTER TABLE mlaa.data_index_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_index_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.data_index_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.data_index_column TO mlaa_app;
GRANT SELECT ON mlaa.data_index_column TO mlaa_maintenance;
ALTER TABLE mlaa.data_index_column ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_index_column FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.data_index_column FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.table_constraint_version TO mlaa_app;
GRANT SELECT ON mlaa.table_constraint_version TO mlaa_maintenance;
ALTER TABLE mlaa.table_constraint_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_constraint_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.table_constraint_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.table_constraint_column TO mlaa_app;
GRANT SELECT ON mlaa.table_constraint_column TO mlaa_maintenance;
ALTER TABLE mlaa.table_constraint_column ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_constraint_column FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.table_constraint_column FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.capacity_estimate_version TO mlaa_app;
GRANT SELECT ON mlaa.capacity_estimate_version TO mlaa_maintenance;
ALTER TABLE mlaa.capacity_estimate_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.capacity_estimate_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.capacity_estimate_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.capacity_estimate_line TO mlaa_app;
GRANT SELECT ON mlaa.capacity_estimate_line TO mlaa_maintenance;
ALTER TABLE mlaa.capacity_estimate_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.capacity_estimate_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.capacity_estimate_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.migration_mapping_line TO mlaa_app;
GRANT SELECT ON mlaa.migration_mapping_line TO mlaa_maintenance;
ALTER TABLE mlaa.migration_mapping_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.migration_mapping_line FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.migration_mapping_line FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.kpi_measurement TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.kpi_measurement TO mlaa_maintenance;
ALTER TABLE mlaa.kpi_measurement ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.kpi_measurement FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.kpi_measurement FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.outside_use TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.outside_use TO mlaa_maintenance;
ALTER TABLE mlaa.outside_use ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.outside_use FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.outside_use FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.outside_write_finding TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.outside_write_finding TO mlaa_maintenance;
ALTER TABLE mlaa.outside_write_finding ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.outside_write_finding FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.outside_write_finding FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.table_composition TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.table_composition TO mlaa_maintenance;
ALTER TABLE mlaa.table_composition ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_composition FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.table_composition FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.table_composition_member TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.table_composition_member TO mlaa_maintenance;
ALTER TABLE mlaa.table_composition_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_composition_member FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.table_composition_member FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- ---------------------------------------------------------------- 손 SQL(hand-wave2a.sql — 뷰 · 식 색인 · 트리거 · 부분 유일)
-- [방침 21] 수용 기준 줄 — 검증 방법은 줄의 배열 칸(따로 된 표를 두지 않는다). 사람이 읽는 줄 번호는 표시 칸: 한 버전 안에서 겹치지 않는다(가리키는 데는 줄 ID를 쓴다)
ALTER TABLE mlaa.acceptance_criterion ADD COLUMN verify_methods text[] NOT NULL DEFAULT '{}'
    CHECK (verify_methods <@ ARRAY['시험', '검토(인스펙션)', '시연', '분석']::text[]);
COMMENT ON COLUMN mlaa.acceptance_criterion.verify_methods IS '검증 방법 여럿(수용 기준 검증 방법 — 줄의 배열 칸)';
CREATE UNIQUE INDEX ux_acceptance_criterion__line_no ON mlaa.acceptance_criterion (org_id, rec_id, ver, line_no);
CREATE INDEX ix_acceptance_criterion__release ON mlaa.acceptance_criterion (org_id, release, moscow);   -- 받치는 조회: 요구 목록의 릴리스 · 등급 거르기와 요구 우선순위 계산

-- [방침 20] 표로 올린 종류의 줄은 고치지 않는다 — 고치면 새 버전의 줄을 넣는다(기록 버전과 같은 규칙). 앱 역할은 넣기와 읽기만
REVOKE UPDATE ON mlaa.acceptance_criterion, mlaa.data_table_version, mlaa.data_column_version, mlaa.table_relation_version, mlaa.table_relation_column,
    mlaa.data_index_version, mlaa.data_index_column, mlaa.table_constraint_version, mlaa.table_constraint_column,
    mlaa.capacity_estimate_version, mlaa.capacity_estimate_line, mlaa.migration_mapping_line FROM mlaa_app;

-- [방침 20] 영구 삭제(묘비) — 표로 올린 종류의 줄은 그 기록이 영구 삭제된 뒤에만 유지 관리 역할이 지운다(기록 줄 · 버전 줄 · 가리키던 연결은 남는다)
CREATE FUNCTION mlaa.tg_kind_row_purge_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM mlaa.record r WHERE r.id = OLD.rec_id AND r.purged_at IS NOT NULL) THEN
    RAISE EXCEPTION '%: 영구 삭제된 기록의 줄만 지울 수 있습니다', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END $f$;
DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['acceptance_criterion', 'data_table_version', 'data_column_version', 'table_relation_version', 'table_relation_column', 'data_index_version',
                           'data_index_column', 'table_constraint_version', 'table_constraint_column', 'capacity_estimate_version', 'capacity_estimate_line', 'migration_mapping_line'] LOOP
    EXECUTE format('GRANT DELETE ON mlaa.%I TO mlaa_maintenance', t);
    EXECUTE format('CREATE TRIGGER tg_%s__purge_only BEFORE DELETE ON mlaa.%I FOR EACH ROW EXECUTE FUNCTION mlaa.tg_kind_row_purge_only()', t, t);
  END LOOP;
END $do$;

-- 데이터 설계 구조 — 목록과 집합 연산을 받치는 색인
CREATE INDEX ix_data_column_version__table ON mlaa.data_column_version (org_id, table_id);              -- 테이블의 컬럼 표 · 용량 계산 · DDL 생성
CREATE INDEX ix_table_relation_version__child ON mlaa.table_relation_version (org_id, child_id);       -- 넣는 순서 · 순환 계산(자식 → 부모)
CREATE INDEX ix_table_relation_version__parent ON mlaa.table_relation_version (org_id, parent_id);
CREATE INDEX ix_migration_mapping_line__tgt ON mlaa.migration_mapping_line (org_id, tgt_col_id);        -- 대응이 빠진 것 계산(대상 컬럼 전체 − 대응된 컬럼)

-- [방침 22] 값 묶음의 목록 거르기 칸 — 식 색인(키는 데이터 항목의 키 그대로). 종류 정의(kinds-2a.json)가 「목록 거르기」로 표시한 칸만
CREATE INDEX ix_record_version__fv_req_class ON mlaa.record_version (org_id, (field_values ->> 'req.class')) WHERE field_values ? 'req.class';
CREATE INDEX ix_record_version__fv_req_group ON mlaa.record_version (org_id, (field_values ->> 'req.group')) WHERE field_values ? 'req.group';
CREATE INDEX ix_record_version__fv_mpol_group ON mlaa.record_version (org_id, (field_values ->> 'mpol.group')) WHERE field_values ? 'mpol.group';
CREATE INDEX ix_record_version__fv_itr_kind ON mlaa.record_version (org_id, (field_values ->> 'itr.kind')) WHERE field_values ? 'itr.kind';

-- [방침 23] 칸 참조 — 추적 링크의 한 종류. 같은 (출발, 출발 칸, 출발 줄 ID, 상대, 상대 줄 ID, 종류)의 끊지 않은 줄은 하나
CREATE UNIQUE INDEX ux_trace_link__field_ref ON mlaa.trace_link (org_id, from_id, from_field, coalesce(from_item, -1), to_id, coalesce(to_item, -1), kind)
    WHERE from_field IS NOT NULL AND ended_at IS NULL;

-- 승인본(계산)에 셋째 길을 더한다: ③ 승인된 테이블 구성의 테이블 머리 버전과 구성 줄(참조로만 든 줄은 빼고)
CREATE OR REPLACE VIEW mlaa.v_record_approved WITH (security_invoker = true) AS
SELECT rv.org_id, rv.rec_id, max(rv.ver) AS approved_ver
FROM mlaa.record_version rv
LEFT JOIN mlaa.change_request cp ON cp.id = rv.proposal_id
WHERE rv.approval_id IS NOT NULL
   OR (cp.approval_id IS NOT NULL AND cp.apply_kind = '승인본 변경')
   OR EXISTS (SELECT 1 FROM mlaa.approval a JOIN mlaa.table_composition c ON c.id = a.tcmp_id
              WHERE c.table_id = rv.rec_id AND c.table_ver = rv.ver)
   OR EXISTS (SELECT 1 FROM mlaa.approval a JOIN mlaa.table_composition_member m ON m.cmp_id = a.tcmp_id
              WHERE m.rec_id = rv.rec_id AND m.ver = rv.ver AND NOT m.ref)
GROUP BY rv.org_id, rv.rec_id;
CREATE INDEX ix_approval__tcmp ON mlaa.approval (tcmp_id) WHERE tcmp_id IS NOT NULL;
CREATE INDEX ix_table_composition_member__rec ON mlaa.table_composition_member (org_id, rec_id, ver);

-- [방침 21] 수용 기준 줄의 줄 ID — 넣을 때 DB가 본다: ① 기록의 다음 줄 ID보다 작아야 한다(먼저 올리고 넣는다)
-- ② 그 기록의 앞 버전 어디엔가 있던 줄 ID이거나(뺀 줄을 같은 ID로 되살릴 수 있다), 앞 버전들의 가장 큰 ID보다 큰 새 ID여야 한다(한 번도 쓰지 않은 빈 번호는 받지 않는다).
--   「옛 ID는 같은 줄이 돌아올 때만 쓴다」는 DB가 알 수 없어 엔진의 규칙이다
CREATE FUNCTION mlaa.tg_acceptance_criterion_line_id() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE seq integer; mx integer;
BEGIN
  SELECT r.line_seq INTO seq FROM mlaa.record r WHERE r.id = NEW.rec_id;
  IF seq IS NULL OR NEW.no >= seq THEN
    RAISE EXCEPTION 'acceptance_criterion.no: 줄 ID는 기록의 다음 줄 ID에서 받아야 합니다' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mlaa.acceptance_criterion WHERE rec_id = NEW.rec_id AND ver < NEW.ver AND no = NEW.no) THEN
    SELECT max(no) INTO mx FROM mlaa.acceptance_criterion WHERE rec_id = NEW.rec_id AND ver < NEW.ver;
    IF mx IS NOT NULL AND NEW.no <= mx THEN
      RAISE EXCEPTION 'acceptance_criterion.no: 한 번도 쓰지 않은 빈 번호는 줄 ID로 받지 않습니다 — 새 줄은 다음 줄 ID에서 받습니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_acceptance_criterion__line_id BEFORE INSERT ON mlaa.acceptance_criterion FOR EACH ROW EXECUTE FUNCTION mlaa.tg_acceptance_criterion_line_id();

-- 끝 점검 — 조직 칸이 필수인 표는 모두 행 단위 격리가 강제돼 있어야 한다(이 파일이 점검하려고 잠깐 푼 것을 다시 걸었는지). 아니면 여기서 멈춘다
DO $do$
DECLARE bad text;
BEGIN
  SELECT string_agg(c.relname, ', ') INTO bad
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'mlaa' AND c.relkind = 'r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
    AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema = 'mlaa' AND k.table_name = c.relname AND k.column_name = 'org_id' AND k.is_nullable = 'NO');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION '행 단위 격리가 강제되지 않은 조직 표: %', bad;
  END IF;
END $do$;
