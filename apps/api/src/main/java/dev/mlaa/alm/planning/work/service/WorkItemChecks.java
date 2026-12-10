package dev.mlaa.alm.planning.work.service;

import dev.mlaa.alm.planning.work.domain.AssignmentRow;
import dev.mlaa.alm.planning.work.domain.WorkLatest;
import dev.mlaa.alm.planning.work.domain.WorkNode;
import dev.mlaa.alm.planning.work.mapper.AssignmentMapper;
import dev.mlaa.alm.planning.work.mapper.WorkMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ProjectLockPort;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 작업(WBS 요소)의 고유 검사 — 칸의 형만으로는 가릴 수 없는 계층 · 기간 · 사람 규칙.
 *
 * <ul>
 *   <li>형제 안 순서는 1 이상
 *   <li>마감은 시작 예정과 같거나 뒤
 *   <li>완료 기준은 요약 작업이 아니면 꼭 채운다(요약 작업은 하위 작업이 다 끝나면 끝난 것이라 비울 수 있다)
 *   <li>단계는 맨 위 작업에만 적는다(하위 작업은 맨 위 작업의 단계를 물려받는다)
 *   <li>작업 코드는 같은 프로젝트의 살아 있는 작업끼리 겹치지 않는다 — 프로젝트를 잠그고 본다
 *   <li>가져온 실제 시작 · 끝은 작업을 만들 때만 적는다. 고칠 때는 앞 버전의 값을 그대로 잇는다. 끝은 시작보다 앞설 수 없다
 *   <li>고른 상태를 바꾸는 사람은 그 작업의 담당과 담당을 정할 수 있는 사람(프로젝트 관리자)이다
 *   <li>마일스톤 아래에는 작업을 달 수 없다(하위 작업이 있는 작업을 마일스톤으로 바꿀 수도 없다)
 *   <li>자기 자신이나 자기 아래 작업을 상위로 고를 수 없다(계층에 순환이 없다) — 프로젝트를 잠그고 본다
 * </ul>
 */
@Component
class WorkItemChecks implements KindChecks {

  private static final String ORDER = "wbs.order";
  private static final String START = "wbs.start_plan";
  private static final String DUE = "wbs.due";
  private static final String DONE = "wbs.done";
  private static final String STATUS = "wbs.status";
  private static final String LEVEL = "wbs.level";
  private static final String PARENT = "wbs.parent";
  private static final String PHASE = "wbs.phase";
  private static final String CODE = "wbs.code";
  private static final String ACTUAL_START = "wbs.actual_start_src";
  private static final String ACTUAL_END = "wbs.actual_end_src";
  private static final String SUMMARY = "요약";
  private static final String MILESTONE = "마일스톤";

  /** 담당을 정하는 행위 — 이 행위를 가진 사람(프로젝트 관리자)은 담당이 아니어도 상태를 고른다 */
  private static final String ASSIGN = "P-ASSIGN";

  private final WorkMapper mapper;
  private final AssignmentMapper assignments;
  private final AuthorizationPort permissions;
  private final ProjectLockPort projects;

  WorkItemChecks(
      WorkMapper mapper,
      AssignmentMapper assignments,
      AuthorizationPort permissions,
      ProjectLockPort projects) {
    this.mapper = mapper;
    this.assignments = assignments;
    this.permissions = permissions;
    this.projects = projects;
  }

  @Override
  public String kind() {
    return WorkItemService.KIND;
  }

  @Override
  public void check(
      CurrentAccount current, UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    WorkLatest latest = recordId == null ? null : mapper.latest(recordId);
    requireStatusChooser(current, projectId, recordId, latest, values);
    check(projectId, recordId, values);
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    requireImportedDates(recordId == null ? null : mapper.latest(recordId), values);
    if (values.get(ORDER) instanceof Integer order && order < 1) {
      throw invalid(ORDER, "순서는 1 이상의 수로 적어 주세요");
    }
    // 날짜는 연-월-일 꼴로 검증돼 있어 글자 차례가 날짜 차례다
    if (values.get(START) instanceof String start
        && values.get(DUE) instanceof String due
        && due.compareTo(start) < 0) {
      throw invalid(DUE, "마감이 시작 예정보다 앞입니다");
    }
    if (values.get(ACTUAL_START) instanceof String start
        && values.get(ACTUAL_END) instanceof String end
        && end.compareTo(start) < 0) {
      throw invalid(ACTUAL_END, "실제 끝이 실제 시작보다 앞입니다");
    }
    if (!SUMMARY.equals(values.get(LEVEL))
        && !(values.get(DONE) instanceof String done && !done.isBlank())) {
      throw invalid(DONE, "완료 기준을 적어 주세요 — 요약 작업만 비울 수 있습니다");
    }
    Object parent = values.get(PARENT);
    if (parent != null && values.get(PHASE) != null) {
      throw invalid(PHASE, "단계는 맨 위 작업에만 적습니다 — 하위 작업은 맨 위 작업의 단계를 따릅니다");
    }
    boolean milestone = MILESTONE.equals(values.get(LEVEL));
    boolean coded = values.get(CODE) instanceof String;
    if (parent == null && !(milestone && recordId != null) && !coded) {
      return;
    }
    // 다른 작업을 따라가며 보는 검사 — 같은 프로젝트의 다른 쓰기와 엇갈리지 않게 잠근다
    projects.lock(projectId);
    if (values.get(CODE) instanceof String code && mapper.codeTaken(projectId, code, recordId)) {
      throw invalid(CODE, "이 프로젝트의 다른 작업이 쓰는 작업 코드입니다");
    }
    if (milestone && recordId != null && mapper.hasChildren(projectId, recordId)) {
      throw invalid(LEVEL, "하위 작업이 있는 작업은 마일스톤으로 바꿀 수 없습니다");
    }
    if (!(parent instanceof String parentText)) {
      return;
    }
    UUID parentId = UUID.fromString(parentText);
    if (parentId.equals(recordId)) {
      throw invalid(PARENT, "자기 자신을 상위로 고를 수 없습니다");
    }
    WorkNode node = mapper.node(projectId, parentId);
    if (node != null && MILESTONE.equals(node.level())) {
      throw invalid(PARENT, "마일스톤 아래에는 작업을 달 수 없습니다");
    }
    if (recordId != null && mapper.ancestors(projectId, parentId).contains(recordId)) {
      throw invalid(PARENT, "자기 아래 작업은 상위로 고를 수 없습니다");
    }
  }

  /**
   * 고른 상태가 바뀌는 쓰기면 보낸 사람이 그 작업의 담당이거나 담당을 정할 수 있는 사람이어야 한다. 새 작업은 담당이 아직 없으므로 상태를 골라 만들려면 담당을 정할 수
   * 있어야 한다. 지금 버전이 승인본이면 보지 않는다 — 승인본은 승인된 변경 요청의 반영으로만 바뀌고, 그 판단은 승인이 한다.
   */
  private void requireStatusChooser(
      CurrentAccount current,
      UUID projectId,
      @Nullable UUID recordId,
      @Nullable WorkLatest latest,
      Map<String, Object> values) {
    Object chosen = values.get(STATUS);
    if (Objects.equals(chosen, latest == null ? null : latest.status())) {
      return;
    }
    if (latest != null && latest.approved()) {
      return;
    }
    if (recordId != null) {
      AssignmentRow assigned = assignments.current(recordId);
      if (assigned != null && assigned.memberId().equals(current.memberId())) {
        return;
      }
    }
    if (!permissions.allowed(current, ASSIGN, projectId)) {
      throw MlaaException.field(
          ErrorCode.ACTION_NOT_PERMITTED,
          "/field_values/" + STATUS,
          "작업의 상태는 그 작업의 담당과 프로젝트 관리자가 고릅니다");
    }
  }

  /** 가져온 실제 시작 · 끝은 만들 때만 적는다 — 고치는 쓰기는 앞 버전의 값을 그대로 이어야 한다 */
  private static void requireImportedDates(
      @Nullable WorkLatest latest, Map<String, Object> values) {
    if (latest == null) {
      return;
    }
    if (!Objects.equals(values.get(ACTUAL_START), latest.actualStartSrc())) {
      throw invalid(ACTUAL_START, "가져온 실제 시작은 작업을 만들 때만 적습니다");
    }
    if (!Objects.equals(values.get(ACTUAL_END), latest.actualEndSrc())) {
      throw invalid(ACTUAL_END, "가져온 실제 끝은 작업을 만들 때만 적습니다");
    }
  }

  private static MlaaException invalid(String field, String detail) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + field, detail);
  }
}
