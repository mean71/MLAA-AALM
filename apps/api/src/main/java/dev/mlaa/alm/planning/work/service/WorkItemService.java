package dev.mlaa.alm.planning.work.service;

import dev.mlaa.alm.planning.api.AssignmentDtos.ShownAssignee;
import dev.mlaa.alm.planning.api.WorkDtos.NextWorkItem;
import dev.mlaa.alm.planning.api.WorkDtos.NextWorkPage;
import dev.mlaa.alm.planning.api.WorkDtos.RecordRef;
import dev.mlaa.alm.planning.api.WorkDtos.WorkItem;
import dev.mlaa.alm.planning.api.WorkDtos.WorkItemPage;
import dev.mlaa.alm.planning.api.WorkDtos.WorkPredecessor;
import dev.mlaa.alm.planning.api.WorkDtos.WorkStatus;
import dev.mlaa.alm.planning.api.WorkItemReads;
import dev.mlaa.alm.planning.work.domain.NextWorkRow;
import dev.mlaa.alm.planning.work.domain.PredecessorRow;
import dev.mlaa.alm.planning.work.domain.WorkItemRow;
import dev.mlaa.alm.planning.work.domain.WorkLinkRow;
import dev.mlaa.alm.planning.work.domain.WorkQuery;
import dev.mlaa.alm.planning.work.domain.WorkWait;
import dev.mlaa.alm.planning.work.mapper.WorkMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 작업(WBS 요소) 읽기 — 목록 · 다음 작업 · 진행 상태. 작업의 값은 기록 엔진의 버전이고(만들기 · 고치기는 기록 연산), 여기서는 읽을 때 계산하는 값을 붙인다.
 *
 * <p>저장하지 않고 계산하는 것: WBS 번호(계층 차례 · 형제 안 순서), 보이는 상태(고른 값 + 열린 변경 요청 · 재확인 대상 · 의존), 실제 시작 · 끝(고른
 * 상태가 바뀐 버전의 시각), 마감 지남, 하위 작업의 끝난 수 · 남은 수, 다음 작업. 한 쪽을 내는 데 쓰는 질의 수는 쪽 크기와 무관하다(목록 · 건수 · 연결된 요구
 * · 담당).
 */
@Service
public class WorkItemService implements WorkItemReads {

  /** 작업의 기록 종류 */
  static final String KIND = "WBS 요소";

  private static final String VIEW = "P-VIEW-CONTENT";

  /** 마감 지남의 「오늘」을 가르는 시간대 */
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

  private static final Set<String> SORTABLE =
      Set.of("wbs_no", "title", "due", "start_plan", "updated_at", "phase");
  private static final Set<String> STATUSES =
      Set.of("차단", "사람 답변 대기", "승인 필요", "재확인 필요", "완료", "진행 중", "다음 예정", "준비 안 됨");
  private static final Set<String> LEVELS = Set.of("요약", "작업 패키지", "마일스톤");
  private static final Set<String> PHASES = Set.of("기획·요구", "설계", "개발", "시험", "배포·운영", "관리");
  private static final Pattern COLON = Pattern.compile(":");

  /** 기다리는 것 한 줄에 이름을 적는 앞 작업 수 */
  private static final int WAIT_NAMES = 3;

  private final WorkMapper mapper;
  private final RecordAccess records;
  private final AssignmentReader assignments;
  private final AssigneeEditRights editRights;
  private final AuthorizationPort permissions;
  private final DbScope scope;
  private final Clock clock;
  private final JsonMapper json = JsonMapper.builder().build();

  WorkItemService(
      WorkMapper mapper,
      @Lazy RecordAccess records,
      AssignmentReader assignments,
      AssigneeEditRights editRights,
      AuthorizationPort permissions,
      DbScope scope,
      Clock clock) {
    this.mapper = mapper;
    this.records = records;
    this.assignments = assignments;
    this.editRights = editRights;
    this.permissions = permissions;
    this.scope = scope;
    this.clock = clock;
  }

  /**
   * 작업 목록 — 기본 차례는 WBS 번호. 거르기는 「열:eq:값」: parent(상위 작업 ID, none이면 맨 위 작업만) · level(계층 단계) ·
   * status(보이는 상태) · overdue(true) · assignee(담당 구성원 ID) · phase(물려받은 단계).
   */
  @Override
  @Transactional(readOnly = true)
  public WorkItemPage list(
      CurrentAccount current,
      UUID projectId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      int page,
      int size) {
    scope.organization(current.organizationId());
    requireProject(current, projectId);
    ListConditions conditions = ListConditions.of(search, null, sort, null, page, size, SORTABLE);
    Filters filters = filters(filter);
    ListConditions.Order order =
        conditions.orders().isEmpty() ? null : conditions.orders().getFirst();
    WorkQuery query =
        new WorkQuery(
            projectId,
            like(conditions.search()),
            filters.byParent,
            filters.parentId,
            filters.level,
            filters.phase,
            filters.status,
            filters.overdue,
            filters.assigneeId,
            today(),
            order == null ? "wbs_no" : order.field(),
            order != null && order.descending(),
            conditions.size(),
            conditions.offset());
    List<WorkItemRow> rows = mapper.items(query);
    int total = mapper.count(query);
    return new WorkItemPage(views(projectId, rows), total, conditions.page(), conditions.size());
  }

  /** 작업 하나의 진행 상태와 기다리는 이유 — 작업이 아닌 기록은 없는 것으로 답한다 */
  @Override
  @Transactional(readOnly = true)
  public WorkStatus status(CurrentAccount current, UUID recordId) {
    scope.organization(current.organizationId());
    RecordAccess.Snapshot work = work(current, recordId);
    WorkItemRow row = mapper.item(work.projectId(), recordId, today());
    if (row == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String status = row.status();
    if (status.equals("승인 필요")) {
      return new WorkStatus(status, "열린 변경 요청의 승인", "사람의 판단", "변경 적용");
    }
    if (status.equals("완료")) {
      return new WorkStatus(status, null, null, null);
    }
    boolean asking = status.equals("사람 답변 대기");
    List<WorkWait> waits =
        asking
            ? mapper.awaitingRequests(recordId, WAIT_NAMES + 1)
            : mapper.waiting(work.projectId(), recordId, WAIT_NAMES + 1);
    if (waits.isEmpty()) {
      return new WorkStatus(status, null, null, null);
    }
    List<String> names = new ArrayList<>();
    for (WorkWait wait : waits.subList(0, Math.min(waits.size(), WAIT_NAMES))) {
      names.add(wait.no() + " " + wait.name());
    }
    String line = String.join(" · ", names) + (waits.size() > WAIT_NAMES ? " 외" : "");
    return new WorkStatus(status, line, asking ? "사람의 판단" : "앞 작업", null);
  }

  /** 다음 작업 — 완료 · 차단이 아니고 앞 작업이 모두 완료된 작업을 연결된 요구의 우선순위 순으로 */
  @Override
  @Transactional(readOnly = true)
  public NextWorkPage next(CurrentAccount current, UUID projectId, int page, int size) {
    scope.organization(current.organizationId());
    requireProject(current, projectId);
    ListConditions conditions = ListConditions.of(null, null, null, null, page, size, Set.of());
    List<NextWorkItem> items = new ArrayList<>();
    for (NextWorkRow row : mapper.nextWork(projectId, conditions.size(), conditions.offset())) {
      items.add(new NextWorkItem(row.id(), row.version(), row.name(), row.moscow()));
    }
    return new NextWorkPage(
        items, mapper.countNextWork(projectId), conditions.page(), conditions.size());
  }

  /** 볼 수 있는 작업 기록 — 없거나 작업이 아니거나 볼 수 없으면 없는 것으로 답한다 */
  RecordAccess.Snapshot work(CurrentAccount current, UUID recordId) {
    RecordAccess.Snapshot snapshot = records.find(recordId, null);
    if (snapshot == null
        || !snapshot.kind().equals(KIND)
        || !permissions.allowed(current, VIEW, snapshot.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return snapshot;
  }

  private void requireProject(CurrentAccount current, UUID projectId) {
    if (mapper.projectName(projectId) == null || !permissions.allowed(current, VIEW, projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
  }

  private LocalDate today() {
    return LocalDate.now(clock.withZone(SERVICE_ZONE));
  }

  private List<WorkItem> views(UUID projectId, List<WorkItemRow> rows) {
    if (rows.isEmpty()) {
      return List.of();
    }
    List<UUID> ids = rows.stream().map(WorkItemRow::id).toList();
    Map<UUID, List<RecordRef>> linked = new LinkedHashMap<>();
    for (WorkLinkRow link : mapper.links(ids)) {
      linked
          .computeIfAbsent(link.workId(), id -> new ArrayList<>())
          .add(new RecordRef(link.requirementId(), link.no(), link.version(), link.title()));
    }
    Map<UUID, List<WorkPredecessor>> before = new LinkedHashMap<>();
    for (PredecessorRow row : mapper.predecessors(projectId, ids)) {
      before
          .computeIfAbsent(row.workId(), id -> new ArrayList<>())
          .add(new WorkPredecessor(row.beforeId(), row.wbsNo(), row.kind()));
    }
    Map<UUID, AssignmentReader.Current> assigned = assignments.current(ids);
    Map<UUID, AssignmentReader.Shown> shownOf = new LinkedHashMap<>();
    for (UUID id : ids) {
      AssignmentReader.Shown shown = AssignmentReader.shown(assigned.get(id), null);
      if (shown != null) {
        shownOf.put(id, shown);
      }
    }
    // 담당인데 고칠 수 없는 사람을 화면이 알리도록 — 이 쪽에 나오는 담당 구성원마다 한 번만 판정한다
    Map<UUID, Boolean> canEdit =
        editRights.of(
            projectId,
            shownOf.values().stream().map(AssignmentReader.Shown::memberId).distinct().toList());
    List<WorkItem> items = new ArrayList<>();
    for (WorkItemRow row : rows) {
      AssignmentReader.Shown shown = shownOf.get(row.id());
      Integer approved = row.approvedVersion();
      items.add(
          new WorkItem(
              row.id(),
              row.no(),
              row.title(),
              row.version(),
              approved,
              approved == null ? "초안" : approved == row.version() ? "승인" : "승인 뒤 고침",
              json.readValue(row.fieldValues(), new TypeReference<Map<String, Object>>() {}),
              row.status(),
              row.wbsNo(),
              row.phase(),
              linked.getOrDefault(row.id(), List.of()),
              row.accountId(),
              row.recheck(),
              row.at(),
              row.actualStart(),
              row.actualEnd(),
              row.overdue(),
              row.childrenDone(),
              row.childrenLeft(),
              shown == null
                  ? null
                  : new ShownAssignee(
                      shown.memberId(),
                      shown.sourceRecordId(),
                      shown.inherited(),
                      canEdit.get(shown.memberId())),
              before.getOrDefault(row.id(), List.of())));
    }
    return items;
  }

  /** 찾기 글자를 LIKE 꼴로 — 글자 그대로 찾는다 */
  private static @Nullable String like(@Nullable String search) {
    if (search == null) {
      return null;
    }
    return "%" + search.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
  }

  private static final class Filters {
    private boolean byParent;
    private @Nullable UUID parentId;
    private @Nullable String level;
    private @Nullable String phase;
    private @Nullable String status;
    private boolean overdue;
    private @Nullable UUID assigneeId;
  }

  private static Filters filters(@Nullable List<String> filter) {
    Filters filters = new Filters();
    if (filter == null) {
      return filters;
    }
    for (String rule : filter) {
      if (rule == null || rule.isBlank()) {
        continue;
      }
      String[] parts = COLON.split(rule, 3);
      if (parts.length != 3 || !parts[1].equals("eq")) {
        throw invalid("열 규칙은 「열:eq:값」 꼴입니다");
      }
      String value = parts[2].strip();
      switch (parts[0]) {
        case "parent" -> {
          filters.byParent = true;
          filters.parentId = value.equals("none") ? null : id(value);
        }
        case "level" -> filters.level = oneOf(LEVELS, value);
        case "phase" -> filters.phase = oneOf(PHASES, value);
        case "status" -> filters.status = oneOf(STATUSES, value);
        case "overdue" -> filters.overdue = value.equals("true");
        case "assignee" -> filters.assigneeId = id(value);
        default -> throw invalid("거를 수 없는 열입니다: " + parts[0]);
      }
    }
    return filters;
  }

  private static String oneOf(Set<String> values, String value) {
    if (!values.contains(value)) {
      throw invalid("없는 값입니다: " + value);
    }
    return value;
  }

  private static UUID id(String value) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException e) {
      throw invalid("ID의 꼴이 맞지 않습니다");
    }
  }

  private static MlaaException invalid(String detail) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/filter", detail);
  }
}
