package dev.mlaa.alm.planning.work.service;

import dev.mlaa.alm.planning.work.domain.WorkNode;
import dev.mlaa.alm.planning.work.mapper.WorkMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.ProjectLockPort;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 작업(WBS 요소)의 고유 검사 — 칸의 형만으로는 가릴 수 없는 계층 · 기간 규칙.
 *
 * <ul>
 *   <li>형제 안 순서는 1 이상
 *   <li>마감은 시작 예정과 같거나 뒤
 *   <li>마일스톤 아래에는 작업을 달 수 없다(하위 작업이 있는 작업을 마일스톤으로 바꿀 수도 없다)
 *   <li>자기 자신이나 자기 아래 작업을 상위로 고를 수 없다(계층에 순환이 없다) — 프로젝트를 잠그고 본다
 * </ul>
 */
@Component
class WorkItemChecks implements KindChecks {

  private static final String ORDER = "wbs.order";
  private static final String START = "wbs.start_plan";
  private static final String DUE = "wbs.due";
  private static final String LEVEL = "wbs.level";
  private static final String PARENT = "wbs.parent";
  private static final String MILESTONE = "마일스톤";

  private final WorkMapper mapper;
  private final ProjectLockPort projects;

  WorkItemChecks(WorkMapper mapper, ProjectLockPort projects) {
    this.mapper = mapper;
    this.projects = projects;
  }

  @Override
  public String kind() {
    return WorkItemService.KIND;
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    if (values.get(ORDER) instanceof Integer order && order < 1) {
      throw invalid(ORDER, "순서는 1 이상의 수로 적어 주세요");
    }
    // 날짜는 연-월-일 꼴로 검증돼 있어 글자 차례가 날짜 차례다
    if (values.get(START) instanceof String start
        && values.get(DUE) instanceof String due
        && due.compareTo(start) < 0) {
      throw invalid(DUE, "마감이 시작 예정보다 앞입니다");
    }
    boolean milestone = MILESTONE.equals(values.get(LEVEL));
    Object parent = values.get(PARENT);
    if (parent == null && !(milestone && recordId != null)) {
      return;
    }
    // 계층을 따라가며 보는 검사 — 같은 프로젝트의 다른 쓰기와 엇갈리지 않게 잠근다
    projects.lock(projectId);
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

  private static MlaaException invalid(String field, String detail) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + field, detail);
  }
}
