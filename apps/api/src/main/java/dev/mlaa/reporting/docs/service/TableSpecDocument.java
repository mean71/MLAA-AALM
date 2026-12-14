package dev.mlaa.reporting.docs.service;

import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.reporting.docs.domain.LineRef;
import dev.mlaa.reporting.docs.domain.RecordLine;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Column;
import dev.mlaa.reporting.docs.dto.DocumentDtos.DocumentView;
import dev.mlaa.reporting.docs.dto.DocumentDtos.FieldPath;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Row;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Section;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Source;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 테이블 정의서(데이터 설계 문서) — 테이블 목록 절, 주제 영역마다 컬럼 정의 절, 그리고 「키와 제약」 · 「색인」 · 「관계」 절. 지금 기록(테이블 · 컬럼 · 테이블
 * 제약 · 색인 · 테이블 관계)에서 그린다.
 *
 * <p>테이블 목록은 한 번에 싣고, 나머지 절은 한 쪽 50줄 — 다음 쪽은 그 절과 커서로 읽는다(큰 문서를 한 응답에 다 싣지 않는다). 컬럼 줄은 테이블 번호 · 컬럼
 * 순서의 차례, 키 · 색인 줄은 테이블 번호 · 기록 번호의 차례. 주제 영역이 비면 「주제 영역 미정」 절. 값이 없으면 빈칸과 그 이유(미정)를 싣는다.
 *
 * <p>컬럼의 PK · 유일(AK)은 그 컬럼이 든 기본 키 · 유일 키 기록에서, FK는 컬럼의 「가리키는 컬럼」에서 계산한다. 관계의 FK 컬럼은 자식 테이블의 컬럼 가운데
 * 가리키는 컬럼이 부모 테이블의 컬럼인 것이다 — 관계 기록에는 FK 칸이 없다.
 */
@Component
class TableSpecDocument {

  static final String FORM = "테이블 정의서";

  static final int PAGE = 50;

  private static final String TABLE = "테이블";
  private static final String COLUMN = "컬럼";
  private static final String CONSTRAINT = "테이블 제약";
  private static final String INDEX = "색인";
  private static final String RELATION = "테이블 관계";
  private static final String NO_SUBJECT = "주제 영역 미정";
  private static final String NOT_SET = "미정";

  /** 그 칸이 이 줄에 해당하지 않거나 선택 칸이 빔 — 키가 아님 · 길이를 받지 않는 형 · CHECK가 아닌 제약의 식 · 설명 */
  private static final String NOT_KEY = "—";

  /** 해당하지만 두지 않기로 한 것이 곧 설계 값 — 기본값 · 허용 범위 */
  private static final String NONE = "없음";

  /** 길이(정밀도)를 받는 형 — 이 형에 길이가 비면 「미정」, 그 밖의 형은 「—」 */
  private static final java.util.Set<String> SIZED =
      java.util.Set.of(
          "varchar",
          "character varying",
          "char",
          "character",
          "bpchar",
          "numeric",
          "decimal",
          "bit",
          "varbit",
          "bit varying");

  private static final String PRIMARY = "기본 키";
  private static final String UNIQUE = "유일 키";

  /** 주제 영역 절이 아닌 절의 ID */
  private static final String KEYS = "keys";

  private static final String INDEXES = "indexes";
  private static final String RELATIONS = "relations";

  private static final List<Column> TABLE_COLUMNS =
      List.of(
          new Column("no", "번호"),
          new Column("title", "테이블"),
          new Column("pname", "물리 이름"),
          new Column("type", "유형"),
          new Column("subject", "주제 영역"),
          new Column("columns", "컬럼 수"),
          new Column("description", "설명"));

  private static final List<Column> COLUMN_COLUMNS =
      List.of(
          new Column("table", "테이블"),
          new Column("order", "순서"),
          new Column("name", "컬럼"),
          new Column("pname", "물리 이름"),
          new Column("domain", "논리 자료형"),
          new Column("ptype", "데이터 타입"),
          new Column("len", "길이"),
          new Column("notnull", "필수"),
          new Column("default", "기본값"),
          new Column("pk", "PK"),
          new Column("fk", "FK(참조 테이블 · 컬럼)"),
          new Column("ak", "유일(AK)"),
          new Column("range", "허용 범위"),
          new Column("pii", "개인정보"),
          new Column("enc", "암호화"),
          new Column("description", "설명"));

  private static final List<Column> KEY_COLUMNS =
      List.of(
          new Column("table", "테이블"),
          new Column("kind", "종류"),
          new Column("name", "이름"),
          new Column("columns", "컬럼과 순서"),
          new Column("expr", "CHECK 식"),
          new Column("description", "설명"));

  private static final List<Column> INDEX_COLUMNS =
      List.of(
          new Column("table", "테이블"),
          new Column("name", "이름"),
          new Column("columns", "컬럼과 순서"),
          new Column("unique", "유일"),
          new Column("purpose", "목적"),
          new Column("queries", "쓰는 조회"));

  private static final List<Column> RELATION_COLUMNS =
      List.of(
          new Column("name", "관계 이름"),
          new Column("parent", "부모 테이블"),
          new Column("child", "자식 테이블"),
          new Column("fk", "FK 컬럼"),
          new Column("card", "카디널리티"),
          new Column("optional", "자식의 부모"),
          new Column("ident", "식별"),
          new Column("on_delete", "지울 때"));

  private final DocumentMapper mapper;
  private final RecordAccess access;
  private final Clock clock;
  private final JsonMapper json = JsonMapper.builder().build();

  TableSpecDocument(DocumentMapper mapper, RecordAccess access, Clock clock) {
    this.mapper = mapper;
    this.access = access;
    this.clock = clock;
  }

  private record Line(RecordLine record, Map<String, Object> values) {
    String id() {
      return record.id().toString();
    }
  }

  /** 절 하나 — 줄(이미 차례대로)과 줄을 그리는 법 */
  private record Part(
      String id, String title, List<Column> columns, List<Line> lines, Function<Line, Row> row) {}

  /** 한 번 읽은 기록들 — 절을 그리는 동안 서로 찾아본다 */
  private final class Model {
    final List<Line> tables;
    final Map<String, Line> tableById = new HashMap<>();
    final Map<String, Line> columnById = new HashMap<>();

    /** 테이블 → 그 테이블의 컬럼(컬럼 순서대로) */
    final Map<String, List<Line>> columnsByTable = new HashMap<>();

    /** 컬럼 → 기본 키 · 유일 키 표지(「PK」 · 「AK 2」 — 여러 컬럼 키면 키 안의 차례) */
    final Map<String, List<String>> keyMarks = new HashMap<>();

    final Map<String, List<String>> constraintColumns;
    final Map<String, List<String>> indexColumns;
    final List<Line> constraints;
    final List<Line> indexes;
    final List<Line> relations;

    Model(UUID projectId) {
      tables = lines(records(projectId, TABLE));
      tables.forEach(table -> tableById.put(table.id(), table));
      List<Line> columns = new ArrayList<>(lines(records(projectId, COLUMN)));
      columns.sort(Comparator.comparingInt(column -> integer(column, "col.order")));
      for (Line column : columns) {
        columnById.put(column.id(), column);
        String table = text(column, "col.table");
        if (table != null && tableById.containsKey(table)) {
          columnsByTable.computeIfAbsent(table, key -> new ArrayList<>()).add(column);
        }
      }
      constraintColumns = byRecord(mapper.constraintColumns(projectId));
      indexColumns = byRecord(mapper.indexColumns(projectId));
      constraints = inTable(lines(records(projectId, CONSTRAINT)), "tcn.table");
      indexes = inTable(lines(records(projectId, INDEX)), "idx.table");
      relations = lines(records(projectId, RELATION));
      for (Line constraint : constraints) {
        String kind = text(constraint, "tcn.kind");
        String mark = PRIMARY.equals(kind) ? "PK" : UNIQUE.equals(kind) ? "AK" : null;
        if (mark == null) {
          continue;
        }
        List<String> keyColumns = constraintColumns.getOrDefault(constraint.id(), List.of());
        for (int i = 0; i < keyColumns.size(); i++) {
          keyMarks
              .computeIfAbsent(keyColumns.get(i), key -> new ArrayList<>())
              .add(keyColumns.size() == 1 ? mark : mark + " " + (i + 1));
        }
      }
    }

    /** 테이블이 살아 있는 줄만 — 테이블 번호 · 기록 번호 차례 */
    private List<Line> inTable(List<Line> lines, String tableKey) {
      List<Line> out = new ArrayList<>();
      for (Line line : lines) {
        String table = text(line, tableKey);
        if (table != null && tableById.containsKey(table)) {
          out.add(line);
        }
      }
      out.sort(
          Comparator.comparing(
                  (Line line) -> sortableNo(tableById.get(text(line, tableKey)).record().no()))
              .thenComparing(line -> sortableNo(line.record().no())));
      return out;
    }

    /** 「TBL-0002 계정」 — 휴지통에 간 테이블이면 빈 글 */
    String tableName(@Nullable String id) {
      Line table = id == null ? null : tableById.get(id);
      if (table == null) {
        return "";
      }
      RecordLine record = table.record();
      return record.no() + " " + (record.title() == null ? "" : record.title());
    }

    String columnName(Line column) {
      String name = text(column, "col.lname");
      if (name != null && !name.isBlank()) {
        return name;
      }
      return column.record().title() == null ? column.record().no() : column.record().title();
    }

    /** 줄 배열이 가리키는 컬럼 이름(차례대로) — 휴지통에 간 컬럼은 뺀다 */
    String columnNames(List<String> ids) {
      List<String> names = new ArrayList<>();
      for (String id : ids) {
        Line column = columnById.get(id);
        if (column != null) {
          names.add(columnName(column));
        }
      }
      return String.join(", ", names);
    }

    /** 관계의 FK 컬럼 — 자식 테이블의 컬럼 가운데 가리키는 컬럼이 부모 테이블의 컬럼인 것(컬럼 순서대로) */
    List<Line> foreignKeys(Line relation) {
      String parent = text(relation, "trl.parent");
      String child = text(relation, "trl.child");
      List<Line> out = new ArrayList<>();
      if (parent == null || child == null) {
        return out;
      }
      for (Line column : columnsByTable.getOrDefault(child, List.of())) {
        String fk = text(column, "col.fk");
        Line target = fk == null ? null : columnById.get(fk);
        if (target != null && parent.equals(text(target, "col.table"))) {
          out.add(column);
        }
      }
      return out;
    }
  }

  /** 권한 · 조직 경계는 부른 쪽(문서 보기)이 이미 판정했다 */
  DocumentView view(
      UUID projectId, String projectName, @Nullable String section, @Nullable String cursor) {
    Model model = new Model(projectId);
    Map<String, Integer> columnCounts = new HashMap<>();
    // 주제 영역 → 그 영역 테이블의 컬럼(테이블 번호 · 컬럼 순서)
    Map<String, List<Line>> bySubject = new TreeMap<>();
    for (Line table : model.tables) {
      bySubject.putIfAbsent(subject(table), new ArrayList<>());
    }
    List<Line> sortedTables = new ArrayList<>(model.tables);
    sortedTables.sort(Comparator.comparing(table -> sortableNo(table.record().no())));
    for (Line table : sortedTables) {
      List<Line> columns = model.columnsByTable.getOrDefault(table.id(), List.of());
      columnCounts.put(table.id(), columns.size());
      bySubject.get(subject(table)).addAll(columns);
    }
    List<String> subjects = new ArrayList<>(bySubject.keySet());
    List<Part> parts = new ArrayList<>();
    for (int i = 0; i < subjects.size(); i++) {
      parts.add(
          new Part(
              sectionId(i),
              subjects.get(i) + " — 컬럼 정의",
              COLUMN_COLUMNS,
              bySubject.get(subjects.get(i)),
              column -> columnRow(model, column)));
    }
    parts.add(new Part(KEYS, "키와 제약", KEY_COLUMNS, model.constraints, line -> keyRow(model, line)));
    parts.add(new Part(INDEXES, "색인", INDEX_COLUMNS, model.indexes, line -> indexRow(model, line)));
    parts.add(
        new Part(
            RELATIONS, "관계", RELATION_COLUMNS, model.relations, line -> relationRow(model, line)));

    List<Section> sections = new ArrayList<>();
    if (section != null) {
      Part part =
          parts.stream()
              .filter(candidate -> candidate.id().equals(section))
              .findFirst()
              .orElseThrow(() -> new MlaaException(ErrorCode.NOT_VISIBLE));
      sections.add(page(part, offset(cursor)));
    } else {
      List<Row> rows = new ArrayList<>();
      for (Line table : model.tables) {
        rows.add(tableRow(table, columnCounts.getOrDefault(table.id(), 0)));
      }
      if (!rows.isEmpty()) {
        sections.add(
            new Section(
                "tables", "테이블 목록 (" + rows.size() + ")", 1, "표", null, TABLE_COLUMNS, rows, null));
      }
      for (Part part : parts) {
        if (!part.lines().isEmpty()) {
          sections.add(page(part, 0));
        }
      }
    }
    int approved = (int) model.tables.stream().filter(table -> table.record().approved()).count();
    Map<String, Integer> summary = new LinkedHashMap<>();
    summary.put("테이블 수", model.tables.size());
    summary.put("컬럼 수", columnCounts.values().stream().mapToInt(Integer::intValue).sum());
    summary.put("주제 영역 수", subjects.size());
    summary.put("승인된 테이블 수", approved);
    summary.put("키와 제약 수", model.constraints.size());
    summary.put("색인 수", model.indexes.size());
    summary.put("관계 수", model.relations.size());
    return new DocumentView(
        FORM,
        FORM,
        projectName,
        OffsetDateTime.now(clock),
        approved < model.tables.size(),
        Map.of(),
        summary,
        sections,
        List.of());
  }

  /** 절 ID — 주제 영역의 차례(같은 자료에서는 늘 같다) */
  private static String sectionId(int index) {
    return "area-" + (index + 1);
  }

  private static Section page(Part part, long offset) {
    List<Row> rows = new ArrayList<>();
    int end = (int) Math.min(part.lines().size(), offset + PAGE);
    for (int i = (int) offset; i < end; i++) {
      rows.add(part.row().apply(part.lines().get(i)));
    }
    return new Section(
        part.id(),
        part.title() + " (" + part.lines().size() + ")",
        1,
        "표",
        null,
        part.columns(),
        rows,
        end < part.lines().size() ? Integer.toString(end) : null);
  }

  private static Row tableRow(Line table, int columns) {
    RecordLine record = table.record();
    Source self = source(record, TABLE, null);
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    put(cells, sources, empty, "no", record.no(), self, null);
    put(cells, sources, empty, "title", record.title(), self, "title");
    put(cells, sources, empty, "pname", text(table, "tbl.pname"), self, "tbl.pname");
    put(cells, sources, empty, "type", text(table, "tbl.type"), self, "tbl.type");
    put(cells, sources, empty, "subject", text(table, "tbl.subject"), self, "tbl.subject");
    cells.put("columns", Integer.toString(columns));
    orNot(cells, sources, "description", record.description(), self, null, NOT_KEY);
    return new Row(cells, sources, empty);
  }

  private static Row columnRow(Model model, Line column) {
    RecordLine record = column.record();
    Source self = source(record, COLUMN, null);
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    tableCell(model, cells, sources, "table", text(column, "col.table"));
    cells.put("order", Integer.toString(integer(column, "col.order")));
    put(cells, sources, empty, "name", text(column, "col.lname"), self, "col.lname");
    put(cells, sources, empty, "pname", text(column, "col.pname"), self, "col.pname");
    put(cells, sources, empty, "domain", text(column, "col.ldomain"), self, "col.ldomain");
    put(cells, sources, empty, "ptype", text(column, "col.ptype"), self, "col.ptype");
    String ptype = text(column, "col.ptype");
    String len = text(column, "col.len");
    if ((len == null || len.isBlank()) && ptype != null && !ptype.isBlank() && !sized(ptype)) {
      // 길이를 받지 않는 형(uuid · integer · timestamptz · text 등) — 정하지 않은 것이 아니라 해당 없음
      cells.put("len", NOT_KEY);
    } else {
      put(cells, sources, empty, "len", len, self, "col.len");
    }
    cells.put("notnull", yesNo(column.values().get("col.notnull")));
    orNot(cells, sources, "default", text(column, "col.default"), self, "col.default", NONE);
    // 키가 아닌 칸은 「—」 — 정해지지 않은 것이 아니라 키가 아니라는 뜻이라 「미정」으로 읽히면 안 된다
    List<String> marks = model.keyMarks.getOrDefault(column.id(), List.of());
    cells.put("pk", orNone(marks.stream().filter(m -> m.startsWith("PK")).toList()));
    cells.put("ak", orNone(marks.stream().filter(m -> m.startsWith("AK")).toList()));
    String fk = text(column, "col.fk");
    Line target = fk == null ? null : model.columnById.get(fk);
    if (fk == null || fk.isBlank()) {
      cells.put("fk", NOT_KEY);
    } else if (target == null) {
      // 가리키던 컬럼이 휴지통에 있다 — 값은 남아 있으나 이을 곳이 없다
      cells.put("fk", "");
      empty.put("fk", "미연결");
    } else {
      cells.put(
          "fk", model.tableName(text(target, "col.table")) + " · " + model.columnName(target));
      sources.put(
          "fk",
          List.of(
              source(record, COLUMN, new FieldPath("col.fk", null)),
              source(target.record(), COLUMN, null)));
    }
    orNot(cells, sources, "range", text(column, "col.range"), self, "col.range", NONE);
    cells.put("pii", yesNo(column.values().get("col.pii")));
    cells.put("enc", yesNo(column.values().get("col.enc")));
    orNot(cells, sources, "description", record.description(), self, null, NOT_KEY);
    return new Row(cells, sources, empty);
  }

  private static boolean sized(String ptype) {
    String base = ptype.toLowerCase(java.util.Locale.ROOT).replaceAll("\\(.*$", "").trim();
    return SIZED.contains(base) && !ptype.contains("(");
  }

  /** 값이 있으면 그 값과 출처, 없으면 「미정」이 아닌 뜻이 정해진 글(없음 · —) */
  private static void orNot(
      Map<String, String> cells,
      Map<String, List<Source>> sources,
      String key,
      @Nullable String value,
      Source self,
      @Nullable String field,
      String none) {
    if (value == null || value.isBlank()) {
      cells.put(key, none);
      return;
    }
    cells.put(key, value);
    sources.put(
        key,
        List.of(
            field == null
                ? self
                : new Source(
                    self.recordId(),
                    self.kind(),
                    self.no(),
                    self.version(),
                    self.approved(),
                    new FieldPath(field, null))));
  }

  private static String orNone(List<String> marks) {
    return marks.isEmpty() ? NOT_KEY : String.join(" · ", marks);
  }

  private static Row keyRow(Model model, Line constraint) {
    RecordLine record = constraint.record();
    Source self = source(record, CONSTRAINT, null);
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    tableCell(model, cells, sources, "table", text(constraint, "tcn.table"));
    String kind = text(constraint, "tcn.kind");
    put(cells, sources, empty, "kind", kind, self, "tcn.kind");
    String pname = text(constraint, "tcn.pname");
    if (pname == null || pname.isBlank()) {
      put(cells, sources, empty, "name", record.title(), self, "title");
    } else {
      put(cells, sources, empty, "name", pname, self, "tcn.pname");
    }
    lineCell(
        model.columnNames(model.constraintColumns.getOrDefault(constraint.id(), List.of())),
        cells,
        sources,
        empty,
        self,
        new FieldPath("tcc.col", "tcnc_lines"));
    if ("CHECK".equals(kind)) {
      put(cells, sources, empty, "expr", text(constraint, "tcn.expr"), self, "tcn.expr");
    } else {
      cells.put("expr", NOT_KEY);
    }
    orNot(cells, sources, "description", record.description(), self, null, NOT_KEY);
    return new Row(cells, sources, empty);
  }

  private static Row indexRow(Model model, Line index) {
    RecordLine record = index.record();
    Source self = source(record, INDEX, null);
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    tableCell(model, cells, sources, "table", text(index, "idx.table"));
    put(cells, sources, empty, "name", record.title(), self, "title");
    lineCell(
        model.columnNames(model.indexColumns.getOrDefault(index.id(), List.of())),
        cells,
        sources,
        empty,
        self,
        new FieldPath("idc.col", "idxc_lines"));
    cells.put("unique", yesNo(index.values().get("idx.unique")));
    put(cells, sources, empty, "purpose", text(index, "idx.purpose"), self, "idx.purpose");
    put(cells, sources, empty, "queries", text(index, "idx.queries"), self, "idx.queries");
    return new Row(cells, sources, empty);
  }

  private static Row relationRow(Model model, Line relation) {
    RecordLine record = relation.record();
    Source self = source(record, RELATION, null);
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    put(cells, sources, empty, "name", record.title(), self, "title");
    tableCell(model, cells, sources, "parent", text(relation, "trl.parent"));
    tableCell(model, cells, sources, "child", text(relation, "trl.child"));
    List<Line> keys = model.foreignKeys(relation);
    if (keys.isEmpty()) {
      // 자식 테이블에 부모를 가리키는 컬럼이 아직 없다 — 고치는 곳은 자식 테이블의 컬럼 표
      cells.put("fk", "");
      empty.put("fk", NOT_SET);
    } else {
      cells.put("fk", String.join(", ", keys.stream().map(model::columnName).toList()));
      sources.put(
          "fk",
          keys.stream()
              .map(key -> source(key.record(), COLUMN, new FieldPath("col.fk", null)))
              .toList());
    }
    put(cells, sources, empty, "card", text(relation, "trl.card"), self, "trl.card");
    cells.put("optional", choice(relation.values().get("trl.optional"), "선택", "필수"));
    cells.put("ident", choice(relation.values().get("trl.ident"), "식별", "비식별"));
    put(cells, sources, empty, "on_delete", text(relation, "trl.on_delete"), self, "trl.on_delete");
    return new Row(cells, sources, empty);
  }

  private static void tableCell(
      Model model,
      Map<String, String> cells,
      Map<String, List<Source>> sources,
      String key,
      @Nullable String id) {
    Line table = id == null ? null : model.tableById.get(id);
    cells.put(key, model.tableName(id));
    if (table != null) {
      sources.put(key, List.of(source(table.record(), TABLE, null)));
    }
  }

  private static void lineCell(
      String names,
      Map<String, String> cells,
      Map<String, List<Source>> sources,
      Map<String, String> empty,
      Source self,
      FieldPath path) {
    if (names.isEmpty()) {
      cells.put("columns", "");
      empty.put("columns", NOT_SET);
      return;
    }
    cells.put("columns", names);
    sources.put(
        "columns",
        List.of(
            new Source(
                self.recordId(), self.kind(), self.no(), self.version(), self.approved(), path)));
  }

  private static Source source(RecordLine record, String kind, @Nullable FieldPath path) {
    return new Source(record.id(), kind, record.no(), record.version(), record.approved(), path);
  }

  private static void put(
      Map<String, String> cells,
      Map<String, List<Source>> sources,
      Map<String, String> empty,
      String key,
      @Nullable String value,
      Source self,
      @Nullable String field) {
    if (value == null || value.isBlank()) {
      cells.put(key, "");
      empty.put(key, NOT_SET);
      return;
    }
    cells.put(key, value);
    sources.put(
        key,
        List.of(
            field == null
                ? self
                : new Source(
                    self.recordId(),
                    self.kind(),
                    self.no(),
                    self.version(),
                    self.approved(),
                    new FieldPath(field, null))));
  }

  /** 그 종류의 기록 — 값을 머리 표에 두는 종류면 머리 표의 값을 붙여 읽는다 */
  private List<RecordLine> records(UUID projectId, String kind) {
    RecordAccess.HeadTable head = access.headTable(kind);
    return mapper.records(
        projectId, kind, head == null ? null : head.table(), head == null ? null : head.columns());
  }

  private List<Line> lines(List<RecordLine> records) {
    List<Line> lines = new ArrayList<>(records.size());
    for (RecordLine record : records) {
      lines.add(new Line(record, json.readValue(record.fieldValues(), new TypeReference<>() {})));
    }
    return lines;
  }

  /** 줄 표의 줄을 기록마다 모은다(읽은 차례 = 기록 안 차례) */
  private static Map<String, List<String>> byRecord(List<LineRef> refs) {
    Map<String, List<String>> out = new HashMap<>();
    for (LineRef ref : refs) {
      out.computeIfAbsent(ref.recordId().toString(), key -> new ArrayList<>())
          .add(ref.ref().toString());
    }
    return out;
  }

  private static String subject(Line table) {
    String value = text(table, "tbl.subject");
    return value == null || value.isBlank() ? NO_SUBJECT : value;
  }

  private static @Nullable String text(Line line, String key) {
    Object value = line.values().get(key);
    return value == null ? null : String.valueOf(value);
  }

  private static int integer(Line line, String key) {
    return line.values().get(key) instanceof Number number ? number.intValue() : Integer.MAX_VALUE;
  }

  private static String yesNo(@Nullable Object value) {
    return choice(value, "예", "아니오");
  }

  private static String choice(@Nullable Object value, String yes, String no) {
    return Boolean.TRUE.equals(value) ? yes : Boolean.FALSE.equals(value) ? no : NOT_SET;
  }

  /** 번호는 숫자 구간을 수로 견준다(TBL-2 &lt; TBL-10) — 자리 수를 맞춘 글로 */
  private static String sortableNo(String no) {
    StringBuilder out = new StringBuilder();
    var matcher = java.util.regex.Pattern.compile("([0-9]+|[^0-9]+)").matcher(no);
    while (matcher.find()) {
      String part = matcher.group();
      out.append(
          Character.isDigit(part.charAt(0))
              ? "0".repeat(Math.max(0, 12 - part.length())) + part
              : part);
    }
    return out.toString();
  }

  private static long offset(@Nullable String cursor) {
    if (cursor == null) {
      return 0;
    }
    try {
      long value = Long.parseLong(cursor);
      if (value < 0) {
        throw new NumberFormatException();
      }
      return value;
    } catch (NumberFormatException e) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/cursor", "다음 쪽 열쇠가 맞지 않습니다");
    }
  }
}
