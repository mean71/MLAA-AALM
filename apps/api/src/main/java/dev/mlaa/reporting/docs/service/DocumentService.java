package dev.mlaa.reporting.docs.service;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.reporting.docs.domain.AreaLine;
import dev.mlaa.reporting.docs.domain.RequirementLine;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Column;
import dev.mlaa.reporting.docs.dto.DocumentDtos.DocumentView;
import dev.mlaa.reporting.docs.dto.DocumentDtos.FieldPath;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Row;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Section;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Source;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 문서 보기 — 양식 하나를 그 프로젝트의 지금 기록으로 그린다.
 *
 * <p>따로 저장한 사본이 아니다. 기록을 고친 뒤 다시 열면 고친 값이 보인다. 칸마다 그 값이 온 기록 · 버전 · 칸을 함께 싣고, 승인되지 않은 버전이 하나라도 들었으면
 * 검토본이다. 기능 영역은 승인 · 후보만 싣고(후보는 절 머리에 표지, 실리면 검토본), 보류 · 폐기 영역과 그 요구는 싣지 않는다. 지금은 요구사항 정의서와 요구사항
 * 추적표를 그린다(모르는 양식은 없는 것으로 답한다).
 */
@Service
public class DocumentService {

  private static final String REQUIREMENTS = "요구사항 정의서";
  private static final String REQUIREMENT = "요구";
  private static final String NOT_SET = "미정";
  private static final String NOT_LINKED = "미연결";
  private static final String CANDIDATE = "후보";

  /** 문서에 싣는 기능 영역의 보이는 상태 — 보류 · 폐기는 싣지 않는다 */
  private static final Set<String> SHOWN_AREAS = Set.of(CANDIDATE, "승인");

  private static final List<Column> COLUMNS =
      List.of(
          new Column("no", "요구 번호"),
          new Column("title", "제목"),
          new Column("class", "분류"),
          new Column("domain", "적용 분야"),
          new Column("moscow", "MoSCoW"),
          new Column("release", "릴리스"),
          new Column("status", "상태"),
          new Column("version", "버전"),
          new Column("criteria", "수용 기준 수"),
          new Column("tasks", "연결 작업 수"),
          new Column("decisions", "관련 결정 수"),
          new Column("open_change_requests", "열린 변경 요청 수"),
          new Column("stale_links", "재확인 대상 수"),
          new Column("updated_at", "마지막 갱신"));

  private final DocumentMapper mapper;
  private final AuthorizationPort permissions;
  private final DbScope scope;
  private final Clock clock;
  private final TraceDocument trace;

  DocumentService(
      DocumentMapper mapper,
      AuthorizationPort permissions,
      DbScope scope,
      Clock clock,
      TraceDocument trace) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.scope = scope;
    this.clock = clock;
    this.trace = trace;
  }

  @Transactional(readOnly = true)
  public DocumentView view(CurrentAccount current, UUID projectId, String form) {
    return view(current, projectId, form, null, null);
  }

  /**
   * 양식 하나를 그린다. 요구사항 추적표는 절(기능 영역)마다 한 쪽씩 싣고, 절과 커서를 주면 그 절의 다음 쪽만 낸다.
   *
   * @param section 다음 쪽을 읽을 절
   * @param cursor 그 절의 next_cursor
   */
  @Transactional(readOnly = true)
  public DocumentView view(
      CurrentAccount current,
      UUID projectId,
      String form,
      @Nullable String section,
      @Nullable String cursor) {
    scope.organization(current.organizationId());
    String projectName = mapper.projectName(projectId);
    if (projectName == null
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)
        || !(form.equals(REQUIREMENTS) || form.equals(TraceDocument.FORM))) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (form.equals(TraceDocument.FORM)) {
      return trace.view(projectId, projectName, section, cursor);
    }
    List<RequirementLine> requirements = mapper.requirements(projectId);
    List<Section> sections = new ArrayList<>();
    int count = 0;
    int criteria = 0;
    int approved = 0;
    boolean candidateArea = false;
    // 기본 보기: 요구사항 문서(기능 영역)별로 묶고 묶음 안은 요구 번호 순, 묶음마다 요구 수.
    // 요구가 없는 영역은 절로 넣지 않는다. 보류 · 폐기 영역은 싣지 않고, 후보 영역은 절 머리에 「후보」를 붙인다 —
    // 후보 영역이 실리면 검토본이다(확정 문서에는 승인된 영역만)
    for (AreaLine area : mapper.areas(projectId)) {
      String display = area.display();
      if (!SHOWN_AREAS.contains(display)) {
        continue;
      }
      List<Row> rows = new ArrayList<>();
      for (RequirementLine line : requirements) {
        if (area.id().equals(line.areaId())) {
          rows.add(row(line));
          criteria += line.criteria();
          approved += line.approved() ? 1 : 0;
        }
      }
      if (rows.isEmpty()) {
        continue;
      }
      count += rows.size();
      boolean candidate = display.equals(CANDIDATE);
      candidateArea = candidateArea || candidate;
      String name = area.title() == null ? area.no() : area.title();
      sections.add(
          new Section(
              area.id().toString(),
              (candidate ? "[" + CANDIDATE + "] " : "") + name + " (" + rows.size() + ")",
              1,
              "표",
              null,
              COLUMNS,
              rows,
              null));
    }
    Map<String, Integer> summary = new LinkedHashMap<>();
    summary.put("요구 수", count);
    summary.put("승인된 요구 수", approved);
    summary.put("수용 기준 수", criteria);
    return new DocumentView(
        form,
        REQUIREMENTS,
        projectName,
        OffsetDateTime.now(clock),
        approved < count || candidateArea,
        Map.of(),
        summary,
        sections,
        List.of());
  }

  private static Row row(RequirementLine line) {
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    put(line, cells, sources, empty, "no", line.no(), null, NOT_SET);
    put(line, cells, sources, empty, "title", line.title(), "title", NOT_SET);
    put(line, cells, sources, empty, "class", line.requirementClass(), "req.class", NOT_SET);
    // 적용 분야 — 고르지 않은 요구는 「미정」으로 비운다
    put(line, cells, sources, empty, "domain", line.domain(), "rqa.area", NOT_SET);
    put(line, cells, sources, empty, "moscow", line.moscow(), "aci.moscow", NOT_SET);
    put(line, cells, sources, empty, "release", line.release(), "aci.release", NOT_SET);
    put(line, cells, sources, empty, "status", line.status(), "req.status", NOT_SET);
    put(line, cells, sources, empty, "version", String.valueOf(line.version()), null, NOT_SET);
    put(line, cells, sources, empty, "criteria", String.valueOf(line.criteria()), null, NOT_SET);
    // 작업 · 결정은 아직 기록 종류로 쓰지 않는다 — 이어진 것이 없다
    put(line, cells, sources, empty, "tasks", null, null, NOT_LINKED);
    put(line, cells, sources, empty, "decisions", null, null, NOT_LINKED);
    put(
        line,
        cells,
        sources,
        empty,
        "open_change_requests",
        String.valueOf(line.openChangeRequests()),
        null,
        NOT_SET);
    put(
        line,
        cells,
        sources,
        empty,
        "stale_links",
        String.valueOf(line.staleLinks()),
        null,
        NOT_SET);
    put(
        line,
        cells,
        sources,
        empty,
        "updated_at",
        line.at().format(DateTimeFormatter.ISO_OFFSET_DATE_TIME),
        null,
        NOT_SET);
    return new Row(cells, sources, empty);
  }

  /** 값이 있으면 칸과 원천을, 없으면 빈칸과 그 이유를 싣는다 */
  private static void put(
      RequirementLine line,
      Map<String, String> cells,
      Map<String, List<Source>> sources,
      Map<String, String> empty,
      String key,
      @Nullable String value,
      @Nullable String field,
      String emptyReason) {
    if (value == null || value.isBlank()) {
      cells.put(key, "");
      empty.put(key, emptyReason);
      return;
    }
    cells.put(key, value);
    sources.put(
        key,
        List.of(
            new Source(
                line.id(),
                REQUIREMENT,
                line.no(),
                line.version(),
                line.approved(),
                field == null
                    ? null
                    : field.startsWith("aci.")
                        ? new FieldPath(null, "aci_lines")
                        : new FieldPath(field, null))));
  }
}
