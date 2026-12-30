package dev.mlaa.alm.planning.requirement.service;

import dev.mlaa.alm.planning.api.RequirementDtos.AreaItem;
import dev.mlaa.alm.planning.api.RequirementDtos.AreaPage;
import dev.mlaa.alm.planning.api.RequirementDtos.Match;
import dev.mlaa.alm.planning.api.RequirementDtos.RequirementItem;
import dev.mlaa.alm.planning.api.RequirementDtos.RequirementPage;
import dev.mlaa.alm.planning.api.RequirementDtos.ShownAssignee;
import dev.mlaa.alm.planning.api.RequirementReads;
import dev.mlaa.alm.planning.requirement.domain.RequirementExtra;
import dev.mlaa.alm.planning.requirement.domain.RequirementQuery;
import dev.mlaa.alm.planning.requirement.mapper.RequirementMapper;
import dev.mlaa.foundation.project.api.ProjectReads;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.RecordHead;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 요구 · 기능 영역 목록 — 고르는 조건과 응답 상태의 재료는 한 SQL에서 함께 읽고(기록 엔진 조각으로 기록 머리 줄을 함께 읽음), 머리 표 값 · 줄 수 · 줄은
 * 엔진의 보기 면에 맡긴다. 프로젝트 읽기 판정과 거부 감사도 엔진 면이 한다
 */
@Service
public class RequirementQueryService implements RequirementReads {

  /** 요구의 딸린 줄(수용 기준 · 업무 규칙) — 요구 목록의 찾은 곳 계산에만 */
  private static final String LINES = "aci_lines";

  /** 딸린 줄의 줄 ID 칸 */
  private static final String LINE_ID = "line_id";

  /** 요구가 든 기능 영역의 칸 */
  private static final String GROUP = "req.group";

  /** 기능 영역 목록의 쓰임 — 보이는 상태의 집합 */
  private static final Map<String, Set<String>> AREA_USES =
      Map.of(
          "select", Set.of("후보", "승인"),
          "review-document", Set.of("후보", "승인"),
          "approved-document", Set.of("승인"));

  private final RequirementMapper mapper;
  private final RecordAccess records;
  private final ProjectReads projects;
  private final AssignmentReader assignments;
  private final DbScope scope;

  RequirementQueryService(
      RequirementMapper mapper,
      RecordAccess records,
      ProjectReads projects,
      AssignmentReader assignments,
      DbScope scope) {
    this.mapper = mapper;
    this.records = records;
    this.projects = projects;
    this.assignments = assignments;
    this.scope = scope;
  }

  /** 기능 영역 목록(평면) — 쓰임별 보이는 상태 집합, 공통 표지, 직접 속한 요구 수 */
  @Override
  @Transactional(readOnly = true)
  public AreaPage areas(
      CurrentAccount current, UUID projectId, boolean includeDiscarded, @Nullable String use) {
    scope.organization(current.organizationId());
    records.requireProjectVisible(current, projectId);
    Set<String> shown = use == null ? null : AREA_USES.get(use);
    if (use != null && shown == null) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/use", "목록 조건의 값이 맞지 않습니다");
    }
    UUID common = projects.commonAreaId(projectId);
    Map<String, Integer> counts = new LinkedHashMap<>();
    for (String line : mapper.requirementCounts(projectId)) {
      int cut = line.lastIndexOf(':');
      counts.put(line.substring(0, cut), Integer.valueOf(line.substring(cut + 1)));
    }
    List<RecordRow> rows = mapper.areas(projectId);
    Map<UUID, AssignmentReader.Current> assigned =
        assignments.current(rows.stream().map(RecordRow::id).toList());
    List<RecordView> views = records.views(projectId, heads(rows), false);
    List<AreaItem> items = new ArrayList<>();
    for (RecordView view : views) {
      Object status = view.fieldValues().get(RequirementKinds.AREA_STATUS);
      boolean approvedHere =
          view.approvedVersion() != null && view.approvedVersion() == view.version();
      String display =
          "폐기".equals(status) || "보류".equals(status)
              ? String.valueOf(status)
              : approvedHere || "승인".equals(status) ? "승인" : "후보";
      if (shown != null ? !shown.contains(display) : !includeDiscarded && display.equals("폐기")) {
        continue;
      }
      String state = display.equals("폐기") ? "폐기" : approvedHere ? "승인" : "초안";
      items.add(
          new AreaItem(
              view.id(),
              view.no(),
              view.title(),
              view.version(),
              state,
              view.approvedVersion(),
              view.fieldValues(),
              display,
              view.id().equals(common),
              counts.getOrDefault(view.id().toString(), 0),
              assigned.containsKey(view.id()) ? assigned.get(view.id()).memberId() : null));
    }
    return new AreaPage(items, items.size(), 1, Math.max(items.size(), 1));
  }

  @Override
  @Transactional(readOnly = true)
  public RequirementPage requirements(
      CurrentAccount current,
      UUID projectId,
      @Nullable String classification,
      @Nullable String areaId,
      @Nullable String release,
      @Nullable String moscow,
      @Nullable String state,
      boolean includeDiscarded,
      @Nullable String only,
      @Nullable String include,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size) {
    return requirements(
        current,
        projectId,
        classification,
        areaId,
        release,
        moscow,
        state,
        includeDiscarded,
        only,
        include,
        search,
        sort,
        page,
        size,
        List.of(),
        null);
  }

  /**
   * 요구 목록 — 계산 값(우선순위) · 직접 담당 · 보이는 담당(물려받음) · 지금 상위 · 찾은 곳을 함께 낸다. 계산하지 못한 값은 빔(0 · 아니오로 채우지 않음).
   */
  @Transactional(readOnly = true)
  public RequirementPage requirements(
      CurrentAccount current,
      UUID projectId,
      @Nullable String classification,
      @Nullable String areaId,
      @Nullable String release,
      @Nullable String moscow,
      @Nullable String state,
      boolean includeDiscarded,
      @Nullable String only,
      @Nullable String include,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size,
      List<String> qualityAreas,
      @Nullable UUID parentId) {
    scope.organization(current.organizationId());
    records.requireProjectVisible(current, projectId);
    choice(classification, Set.of("기능", "비기능", "미정"));
    releaseChoice(release);
    choice(moscow, Set.of("필수", "권장", "선택", "제외"));
    choice(state, Set.of("초안", "승인", "폐기"));
    choice(include, Set.of("lines"));
    choice(only, Set.of("검증 방법 없음", "시험 케이스 없음", "받은 설계 없음"));
    for (String code : qualityAreas) {
      choice(code, Set.of("데이터", "보안", "성능"));
    }
    UUID area = null;
    if (areaId != null) {
      try {
        area = UUID.fromString(areaId);
      } catch (IllegalArgumentException e) {
        throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/area_id", "기능 영역 ID의 꼴이 맞지 않습니다");
      }
    }
    if (page < 1
        || !Set.of(25, 50, 100).contains(size)
        || (search != null && search.length() > 200)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    List<RequirementQuery.Order> orders = new ArrayList<>();
    for (String value : (sort == null || sort.isBlank() ? "no" : sort).split(",", -1)) {
      boolean descending = value.startsWith("-");
      String field = descending ? value.substring(1) : value;
      choice(
          field,
          Set.of(
              "no",
              "title",
              "version",
              "state",
              "req.class",
              "req.group",
              "req.status",
              "req.order",
              "record_version_at"));
      orders.add(new RequirementQuery.Order(field, descending));
    }
    List<String> areas = List.copyOf(new LinkedHashSet<>(qualityAreas));
    RequirementQuery query =
        new RequirementQuery(
            classification,
            release,
            moscow,
            state,
            includeDiscarded,
            only,
            search,
            orders,
            areas,
            parentId,
            area);
    List<RecordRow> rows = mapper.requirements(projectId, query, size, (long) (page - 1) * size);
    List<RequirementItem> items =
        requirementItems(projectId, rows, "lines".equals(include), search);
    Map<String, Integer> gaps = new LinkedHashMap<>();
    for (String gap : List.of("검증 방법 없음", "시험 케이스 없음", "받은 설계 없음")) {
      RequirementQuery condition =
          new RequirementQuery(
              classification,
              release,
              moscow,
              state,
              includeDiscarded,
              gap,
              search,
              orders,
              areas,
              parentId,
              area);
      gaps.put(gap, mapper.countRequirements(projectId, condition));
    }
    return new RequirementPage(items, mapper.countRequirements(projectId, query), page, size, gaps);
  }

  /**
   * 요구 줄에 계산 값 · 담당 · 상위 · 찾은 곳을 붙인다 — 한 쪽의 줄을 모아 한 번씩 읽는다. 찾기 글이 있으면 줄을 실어 읽어 찾은 곳에 쓰고, 요청이 줄을 안
   * 실으면 응답에서는 뺀다(줄 수는 남김)
   */
  private List<RequirementItem> requirementItems(
      UUID projectId, List<RecordRow> rows, boolean withLines, @Nullable String search) {
    List<UUID> ids = rows.stream().map(RecordRow::id).toList();
    Map<UUID, RequirementExtra> extras = new LinkedHashMap<>();
    if (!ids.isEmpty()) {
      mapper.requirementExtras(ids).forEach(extra -> extras.put(extra.id(), extra));
    }
    String needle = search == null || search.isBlank() ? null : search.toLowerCase(Locale.ROOT);
    List<RecordView> loaded = records.views(projectId, heads(rows), withLines || needle != null);
    Set<UUID> assigned = new LinkedHashSet<>(ids);
    for (RecordView view : loaded) {
      if (view.fieldValues().get(GROUP) instanceof String area) {
        assigned.add(UUID.fromString(area));
      }
    }
    Map<UUID, AssignmentReader.Current> current = assignments.current(assigned);
    List<RequirementItem> items = new ArrayList<>();
    for (RecordView full : loaded) {
      List<Match> found = needle == null ? null : matches(full, needle);
      RecordView view = requirementView(withLines ? full : full.withoutLines());
      RequirementExtra extra = extras.get(view.id());
      Map<String, Object> derived = new LinkedHashMap<>();
      if (extra != null && extra.moscow() != null) {
        derived.put("req.moscow", extra.moscow());
      }
      AssignmentReader.Current direct = current.get(view.id());
      AssignmentReader.Current area =
          view.fieldValues().get(GROUP) instanceof String areaId
              ? current.get(UUID.fromString(areaId))
              : null;
      AssignmentReader.Shown shown = AssignmentReader.shown(direct, area);
      items.add(
          new RequirementItem(
              view.id(),
              view.kind(),
              view.no(),
              view.title(),
              view.version(),
              view.approvedVersion(),
              view.state(),
              view.fieldValues(),
              view.at(),
              view.accountId(),
              view.lineCounts(),
              view.description(),
              view.gitLink(),
              derived,
              direct == null ? null : direct.memberId(),
              shown == null
                  ? null
                  : new ShownAssignee(shown.memberId(), shown.sourceRecordId(), shown.inherited()),
              extra == null ? null : extra.parentId(),
              found));
    }
    return items;
  }

  /** 매퍼가 읽은 기록 줄을 공개 면의 머리 줄로 — 칸이 같다(계층 규칙 때문에 형식만 다름) */
  private static List<RecordHead> heads(List<RecordRow> rows) {
    List<RecordHead> heads = new ArrayList<>(rows.size());
    for (RecordRow row : rows) {
      heads.add(
          new RecordHead(
              row.id(),
              row.projectId(),
              row.kind(),
              row.no(),
              row.trashedAt(),
              row.version(),
              row.latestVersion(),
              row.approvedVersion(),
              row.title(),
              row.fieldValues(),
              row.at(),
              row.accountId(),
              row.origin(),
              row.approved(),
              row.description(),
              row.gitLink(),
              row.trashedById()));
    }
    return heads;
  }

  /** 찾기로 일치한 곳 — 제목 · 설명 · 줄 본문(줄이면 줄 ID). 대소문자는 가리지 않는다 */
  private static List<Match> matches(RecordView view, String needle) {
    List<Match> found = new ArrayList<>();
    if (contains(view.title(), needle)) {
      found.add(new Match("title", null));
    }
    if (contains(view.description(), needle)) {
      found.add(new Match("description", null));
    }
    if (view.fieldValues().get(LINES) instanceof List<?> lines) {
      for (Object item : lines) {
        if (item instanceof Map<?, ?> line
            && line.get("aci.text") instanceof String text
            && contains(text, needle)
            && line.get(LINE_ID) instanceof Integer lineId) {
          found.add(new Match("aci.text", lineId));
        }
      }
    }
    return found;
  }

  private static boolean contains(@Nullable String text, String needle) {
    return text != null && text.toLowerCase(Locale.ROOT).contains(needle);
  }

  /** 릴리스 조건은 1부터의 순번이거나 비운 줄을 뜻하는 '미정'이다. */
  private static void releaseChoice(@Nullable String value) {
    if (value != null && !value.matches("[1-9][0-9]{0,8}|미정")) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
  }

  private static void choice(@Nullable String value, Set<String> allowed) {
    if (value != null && !allowed.contains(value)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
  }

  /** 요구의 상태 — 폐기 · 승인(지금 판이 승인본) · 초안 */
  private static RecordView requirementView(RecordView item) {
    String state =
        "폐기".equals(item.fieldValues().get("req.status"))
            ? "폐기"
            : item.approvedVersion() != null && item.approvedVersion() == item.version()
                ? "승인"
                : "초안";
    return new RecordView(
        item.id(),
        item.kind(),
        item.no(),
        item.title(),
        item.version(),
        item.approvedVersion(),
        state,
        item.fieldValues(),
        item.at(),
        item.accountId(),
        item.lineCounts(),
        item.description(),
        item.gitLink(),
        item.trashedAt(),
        item.trashedById());
  }
}
