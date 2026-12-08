package dev.mlaa.reporting.docs.service;

import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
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
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 테이블 정의서(데이터 설계 문서) — 테이블 목록 절 하나와 주제 영역마다 컬럼 정의 절 하나. 지금 기록(테이블 · 컬럼)에서 그린다.
 *
 * <p>테이블 목록은 한 번에 싣고, 컬럼 정의 절은 한 쪽 50줄 — 다음 쪽은 그 절과 커서로 읽는다(큰 문서를 한 응답에 다 싣지 않는다). 컬럼 줄은 테이블 번호 ·
 * 컬럼 순서의 차례. 주제 영역이 비면 「주제 영역 미정」 절. 값이 없으면 빈칸과 그 이유(미정)를 싣는다.
 */
@Component
class TableSpecDocument {

  static final String FORM = "테이블 정의서";

  static final int PAGE = 50;

  private static final String TABLE = "테이블";
  private static final String COLUMN = "컬럼";
  private static final String NO_SUBJECT = "주제 영역 미정";
  private static final String NOT_SET = "미정";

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
          new Column("notnull", "필수"),
          new Column("pii", "개인정보"),
          new Column("enc", "암호화"));

  private final DocumentMapper mapper;
  private final RecordAccess access;
  private final Clock clock;
  private final JsonMapper json = JsonMapper.builder().build();

  TableSpecDocument(DocumentMapper mapper, RecordAccess access, Clock clock) {
    this.mapper = mapper;
    this.access = access;
    this.clock = clock;
  }

  private record Line(RecordLine record, Map<String, Object> values) {}

  /** 권한 · 조직 경계는 부른 쪽(문서 보기)이 이미 판정했다 */
  DocumentView view(
      UUID projectId, String projectName, @Nullable String section, @Nullable String cursor) {
    List<Line> tables = lines(records(projectId, TABLE));
    List<Line> columns = lines(records(projectId, COLUMN));
    Map<String, Line> tableById = new HashMap<>();
    tables.forEach(table -> tableById.put(table.record().id().toString(), table));
    Map<String, Integer> columnCounts = new HashMap<>();
    // 주제 영역 → 그 영역 테이블의 컬럼(테이블 번호 · 컬럼 순서)
    Map<String, List<Line>> bySubject = new TreeMap<>();
    for (Line table : tables) {
      bySubject.putIfAbsent(subject(table), new ArrayList<>());
    }
    List<Line> sorted = new ArrayList<>(columns);
    sorted.sort(
        Comparator.comparing(
                (Line column) -> {
                  Line table = tableById.get(text(column, "col.table"));
                  return table == null ? "" : sortableNo(table.record().no());
                })
            .thenComparingInt(column -> integer(column, "col.order")));
    for (Line column : sorted) {
      Line table = tableById.get(text(column, "col.table"));
      if (table == null) {
        continue;
      }
      columnCounts.merge(table.record().id().toString(), 1, Integer::sum);
      bySubject.get(subject(table)).add(column);
    }
    List<String> subjects = new ArrayList<>(bySubject.keySet());
    List<Section> sections = new ArrayList<>();
    if (section != null) {
      int index = subjects.indexOf(subjectOf(section, subjects));
      if (index < 0) {
        throw new MlaaException(ErrorCode.NOT_VISIBLE);
      }
      sections.add(
          columnSection(
              index,
              subjects.get(index),
              bySubject.get(subjects.get(index)),
              tableById,
              offset(cursor)));
    } else {
      List<Row> rows = new ArrayList<>();
      for (Line table : tables) {
        rows.add(tableRow(table, columnCounts.getOrDefault(table.record().id().toString(), 0)));
      }
      if (!rows.isEmpty()) {
        sections.add(
            new Section(
                "tables", "테이블 목록 (" + rows.size() + ")", 1, "표", null, TABLE_COLUMNS, rows, null));
      }
      for (int i = 0; i < subjects.size(); i++) {
        List<Line> lines = bySubject.get(subjects.get(i));
        if (!lines.isEmpty()) {
          sections.add(columnSection(i, subjects.get(i), lines, tableById, 0));
        }
      }
    }
    int approved = (int) tables.stream().filter(table -> table.record().approved()).count();
    Map<String, Integer> summary = new LinkedHashMap<>();
    summary.put("테이블 수", tables.size());
    summary.put("컬럼 수", columnCounts.values().stream().mapToInt(Integer::intValue).sum());
    summary.put("주제 영역 수", subjects.size());
    summary.put("승인된 테이블 수", approved);
    return new DocumentView(
        FORM,
        FORM,
        projectName,
        OffsetDateTime.now(clock),
        approved < tables.size(),
        Map.of(),
        summary,
        sections,
        List.of());
  }

  /** 절 ID — 주제 영역의 차례(같은 자료에서는 늘 같다) */
  private static String sectionId(int index) {
    return "area-" + (index + 1);
  }

  private static @Nullable String subjectOf(String section, List<String> subjects) {
    for (int i = 0; i < subjects.size(); i++) {
      if (sectionId(i).equals(section)) {
        return subjects.get(i);
      }
    }
    return null;
  }

  private Section columnSection(
      int index, String subject, List<Line> lines, Map<String, Line> tableById, long offset) {
    List<Row> rows = new ArrayList<>();
    int end = (int) Math.min(lines.size(), offset + PAGE);
    for (int i = (int) offset; i < end; i++) {
      Line column = lines.get(i);
      rows.add(columnRow(column, tableById.get(text(column, "col.table"))));
    }
    return new Section(
        sectionId(index),
        subject + " — 컬럼 정의 (" + lines.size() + ")",
        1,
        "표",
        null,
        COLUMN_COLUMNS,
        rows,
        end < lines.size() ? Integer.toString(end) : null);
  }

  private static Row tableRow(Line table, int columns) {
    RecordLine record = table.record();
    Source self =
        new Source(record.id(), TABLE, record.no(), record.version(), record.approved(), null);
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    put(cells, sources, empty, "no", record.no(), self, null);
    put(cells, sources, empty, "title", record.title(), self, "title");
    put(cells, sources, empty, "pname", text(table, "tbl.pname"), self, "tbl.pname");
    put(cells, sources, empty, "type", text(table, "tbl.type"), self, "tbl.type");
    put(cells, sources, empty, "subject", text(table, "tbl.subject"), self, "tbl.subject");
    cells.put("columns", Integer.toString(columns));
    put(cells, sources, empty, "description", record.description(), self, null);
    return new Row(cells, sources, empty);
  }

  private static Row columnRow(Line column, @Nullable Line table) {
    RecordLine record = column.record();
    Source self =
        new Source(record.id(), COLUMN, record.no(), record.version(), record.approved(), null);
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    if (table != null) {
      RecordLine owner = table.record();
      cells.put("table", owner.no() + " " + (owner.title() == null ? "" : owner.title()));
      sources.put(
          "table",
          List.of(
              new Source(owner.id(), TABLE, owner.no(), owner.version(), owner.approved(), null)));
    }
    cells.put("order", Integer.toString(integer(column, "col.order")));
    put(cells, sources, empty, "name", text(column, "col.lname"), self, "col.lname");
    put(cells, sources, empty, "pname", text(column, "col.pname"), self, "col.pname");
    put(cells, sources, empty, "domain", text(column, "col.ldomain"), self, "col.ldomain");
    cells.put("notnull", yesNo(column.values().get("col.notnull")));
    cells.put("pii", yesNo(column.values().get("col.pii")));
    cells.put("enc", yesNo(column.values().get("col.enc")));
    return new Row(cells, sources, empty);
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
    return Boolean.TRUE.equals(value) ? "예" : Boolean.FALSE.equals(value) ? "아니오" : NOT_SET;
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
