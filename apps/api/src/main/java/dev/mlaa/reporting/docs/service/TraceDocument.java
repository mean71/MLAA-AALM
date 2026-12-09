package dev.mlaa.reporting.docs.service;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.reporting.docs.domain.AreaLine;
import dev.mlaa.reporting.docs.domain.TraceCount;
import dev.mlaa.reporting.docs.domain.TraceLine;
import dev.mlaa.reporting.docs.domain.TraceRef;
import dev.mlaa.reporting.docs.domain.TraceSummary;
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
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 요구사항 추적표(전체 양식) — 요구마다 이어진 것과 비어 있는 것을 지금 기록으로 계산한다.
 *
 * <p>줄은 요구 목록의 기본 범위(휴지통 · 폐기 뺌)와 같고, 미추적 항목(검증 방법 없음 · 시험 케이스 없음 · 받은 설계 없음)은 요구 목록의 「없음 n」과 같은 식
 * 하나로 센다. 낡은 버전 참조는 기록의 추적 링크 목록과 같은 식(고정한 상대 판 &lt; 상대의 지금 판)이다. 양식의 열 가운데 그 종류의 기록이 아직 없는 열(원 요구
 * · 설계 · 프로그램 · 시험 · 결과 · 결함)은 지어 채우지 않고 「미연결」로 비운다. 기능 영역마다 절 하나, 절 안은 한 쪽 50줄 — 다음 쪽은 그 절과 커서로
 * 읽는다.
 */
@Component
class TraceDocument {

  static final String FORM = "요구사항 추적표";

  /** 기능 영역이 없는 요구의 절 */
  static final String UNASSIGNED = "unassigned";

  static final int PAGE = 50;

  private static final String REQUIREMENT = "요구";
  private static final String AREA = "요구사항 문서";
  private static final String AREA_STATUS = "rg.status";
  private static final String NOT_SET = "미정";
  private static final String NOT_LINKED = "미연결";

  /** 그 종류의 기록이 아직 없어 이을 수 없는 열 — 지어 채우지 않는다 */
  private static final List<String> UNLINKED =
      List.of(
          "origin",
          "usecase",
          "screen",
          "api",
          "table",
          "program",
          "unit",
          "integration",
          "system",
          "result",
          "verdict",
          "defect");

  /** 양식의 열 차례. 「이어진 요구」(related)만 양식의 고정 열이 아니라 화면에서만 켜는 열이다 — 화면이 기본으로 끄고, 인쇄 · 확정본에 싣지 않는다. */
  private static final List<Column> COLUMNS =
      List.of(
          new Column("origin", "원 요구"),
          new Column("no", "요구"),
          new Column("title", "요구 이름"),
          new Column("state", "상태"),
          new Column("moscow", "우선순위"),
          new Column("criteria", "수용 기준 줄"),
          new Column("verify", "검증 방법"),
          new Column("related", "이어진 요구"),
          new Column("usecase", "유스케이스"),
          new Column("screen", "화면"),
          new Column("api", "API"),
          new Column("table", "테이블"),
          new Column("program", "프로그램"),
          new Column("unit", "단위 시험 케이스"),
          new Column("integration", "통합 시험 케이스"),
          new Column("system", "시스템 시험 케이스"),
          new Column("result", "단계별 최신 결과"),
          new Column("verdict", "시험 판정"),
          new Column("defect", "열린 결함"),
          new Column("note", "비고"));

  private final DocumentMapper mapper;
  private final Clock clock;

  TraceDocument(DocumentMapper mapper, Clock clock) {
    this.mapper = mapper;
    this.clock = clock;
  }

  /** 권한 · 조직 경계는 부른 쪽(문서 보기)이 이미 판정했다 */
  DocumentView view(
      UUID projectId, String projectName, @Nullable String section, @Nullable String cursor) {
    Map<String, Integer> counts = new HashMap<>();
    for (TraceCount count : mapper.traceCounts(projectId)) {
      counts.put(count.areaId() == null ? UNASSIGNED : count.areaId().toString(), count.count());
    }
    List<Section> sections = new ArrayList<>();
    if (section != null) {
      long offset = offset(cursor);
      String title = null;
      for (AreaLine area : mapper.groups(projectId, AREA, AREA_STATUS)) {
        if (area.id().toString().equals(section)) {
          title = title(area, counts.getOrDefault(section, 0));
        }
      }
      if (UNASSIGNED.equals(section)) {
        title = unassignedTitle(counts.getOrDefault(UNASSIGNED, 0));
      }
      if (title == null) {
        throw new MlaaException(ErrorCode.NOT_VISIBLE);
      }
      sections.add(section(projectId, section, title, counts.getOrDefault(section, 0), offset));
    } else {
      for (AreaLine area : mapper.groups(projectId, AREA, AREA_STATUS)) {
        String id = area.id().toString();
        int total = counts.getOrDefault(id, 0);
        if (total > 0) {
          sections.add(section(projectId, id, title(area, total), total, 0));
        }
      }
      int unassigned = counts.getOrDefault(UNASSIGNED, 0);
      if (unassigned > 0) {
        sections.add(section(projectId, UNASSIGNED, unassignedTitle(unassigned), unassigned, 0));
      }
    }
    TraceSummary sum = mapper.traceSummary(projectId);
    Map<String, Integer> summary = new LinkedHashMap<>();
    summary.put("요구 수", sum.requirements());
    summary.put("승인된 요구 수", sum.approved());
    summary.put("수용 기준 줄 수", sum.criteria());
    summary.put("검증 방법 없음", sum.noVerify());
    summary.put("시험 케이스 없음", sum.noCase());
    summary.put("받은 설계 없음", sum.noDesign());
    summary.put("낡은 버전 참조", sum.staleRequirements());
    summary.put("낡은 연결", sum.staleLinks());
    return new DocumentView(
        FORM,
        FORM,
        projectName,
        OffsetDateTime.now(clock),
        sum.approved() < sum.requirements(),
        Map.of(),
        summary,
        sections,
        List.of());
  }

  private Section section(UUID projectId, String id, String title, int total, long offset) {
    boolean unassigned = UNASSIGNED.equals(id);
    List<TraceLine> lines =
        mapper.traceLines(
            projectId, unassigned ? null : UUID.fromString(id), unassigned, PAGE, offset);
    Map<UUID, List<TraceRef>> refs = new HashMap<>();
    if (!lines.isEmpty()) {
      for (TraceRef ref : mapper.traceRefs(lines.stream().map(TraceLine::id).toList())) {
        refs.computeIfAbsent(ref.fromId(), key -> new ArrayList<>()).add(ref);
      }
    }
    List<Row> rows = new ArrayList<>();
    for (TraceLine line : lines) {
      rows.add(row(line, refs.getOrDefault(line.id(), List.of())));
    }
    long next = offset + lines.size();
    return new Section(
        id, title, 1, "표", null, COLUMNS, rows, next < total ? Long.toString(next) : null);
  }

  private static Row row(TraceLine line, List<TraceRef> refs) {
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    boolean approved = line.approvedVersion() != null && line.approvedVersion() == line.version();
    Source self = new Source(line.id(), REQUIREMENT, line.no(), line.version(), approved, null);
    for (String key : UNLINKED) {
      cells.put(key, "");
      empty.put(key, NOT_LINKED);
    }
    cells.put("no", line.no() + " v" + line.version());
    sources.put("no", List.of(self));
    put(cells, sources, empty, "title", line.title(), self, "title");
    cells.put("state", state(line));
    sources.put("state", List.of(self));
    put(cells, sources, empty, "moscow", line.moscow(), self, null);
    cells.put("criteria", Integer.toString(line.criteria()));
    sources.put("criteria", List.of(self));
    put(cells, sources, empty, "verify", line.verify(), self, null);
    // 이어진 요구 — 상대마다 한 줄, 글의 차례가 원천 배열의 차례
    if (refs.isEmpty()) {
      cells.put("related", "");
      empty.put("related", NOT_LINKED);
    } else {
      List<String> text = new ArrayList<>();
      List<Source> targets = new ArrayList<>();
      for (TraceRef ref : refs) {
        text.add(
            ref.kind()
                + " "
                + ref.toNo()
                + " v"
                + ref.toVersion()
                + (ref.stale() ? " — 낡음(지금 v" + ref.toLatest() + ")" : ""));
        targets.add(
            new Source(
                ref.toId(), REQUIREMENT, ref.toNo(), ref.toVersion(), ref.toApproved(), null));
      }
      cells.put("related", String.join("\n", text));
      sources.put("related", targets);
    }
    List<String> notes = new ArrayList<>();
    if (line.noVerify()) {
      notes.add("검증 방법 없음");
    }
    if (line.noCase()) {
      notes.add("시험 케이스 없음");
    }
    if (line.noDesign()) {
      notes.add("받은 설계 없음");
    }
    // 낡은 연결은 상대 종류와 무관하게 센다(기능 영역을 가리키는 칸의 연결 포함) — 요약의 셈과 같은 식
    if (line.staleLinks() > 0) {
      notes.add("낡은 버전 참조 " + line.staleLinks());
    }
    cells.put("note", String.join(" · ", notes));
    if (notes.isEmpty()) {
      empty.put("note", NOT_SET);
    }
    return new Row(cells, sources, empty);
  }

  /** 지금 판의 승인 상태(요구 목록과 같은 말) — 승인본이 한 번도 없는 요구는 「승인 전」 표지 */
  private static String state(TraceLine line) {
    Integer approved = line.approvedVersion();
    if (approved == null) {
      return "초안 — 승인 전";
    }
    if (approved == line.version()) {
      return "승인";
    }
    return "초안(승인본 v" + approved + ")";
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

  private static String title(AreaLine area, int count) {
    String name = area.title() == null ? area.no() : area.title();
    String display = area.display();
    return ("승인".equals(display) ? "" : "[" + display + "] ") + name + " (" + count + ")";
  }

  private static String unassignedTitle(int count) {
    return "기능 영역 미정 (" + count + ")";
  }

  /** 커서 = 그 절에서 건너뛸 줄 수 */
  private static long offset(@Nullable String cursor) {
    if (cursor == null || cursor.isBlank()) {
      return 0;
    }
    try {
      long value = Long.parseLong(cursor);
      if (value < 0) {
        throw new NumberFormatException();
      }
      return value;
    } catch (NumberFormatException e) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/cursor", "커서의 꼴이 맞지 않습니다");
    }
  }
}
