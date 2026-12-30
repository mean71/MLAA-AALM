package dev.mlaa.alm.planning.requirement.service;

import dev.mlaa.foundation.project.api.ProjectReads;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * 기능 영역의 종류 규칙 — 프로젝트의 공통 기능 영역은 폐기하거나 지우지 못하고, 요구가 가리키는 기능 영역은 휴지통에 넣지 못한다. 기록 엔진은 {@code @Lazy}로
 * 받는다(엔진이 이 훅 목록을 받으므로 같은 실행 안의 빈 순환만 끊는다).
 */
@Component
class AreaChecks implements KindChecks {

  private final ProjectReads projects;
  private final RecordAccess records;

  AreaChecks(ProjectReads projects, @Lazy RecordAccess records) {
    this.projects = projects;
    this.records = records;
  }

  @Override
  public String kind() {
    return RequirementKinds.AREA;
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {}

  @Override
  public @Nullable String trashGuardedBy() {
    return RequirementKinds.REQUIREMENT;
  }

  /** 공통 기능 영역은 폐기하지 못한다 — 직접 고치기 · 되돌리기 · 변경 요청 반영이 같은 검사를 지난다 */
  @Override
  public void beforeValues(UUID projectId, UUID recordId, Map<String, Object> values) {
    if (RequirementKinds.DISCARDED.equals(values.get(RequirementKinds.AREA_STATUS))
        && recordId.equals(projects.commonAreaId(projectId))) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          "/field_values/" + RequirementKinds.AREA_STATUS,
          "공통 기능 영역은 폐기하지 못합니다");
    }
  }

  /** 공통 기능 영역은 지우지 못하고, 요구가 가리키는 기능 영역은 휴지통에 넣지 못한다(가리키는 요구를 먼저 옮기거나 풀어야 한다) */
  @Override
  public void beforeDelete(UUID projectId, UUID recordId, boolean toTrash) {
    if (recordId.equals(projects.commonAreaId(projectId))) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "공통 기능 영역은 지우지 못합니다");
    }
    // 휴지통 짝은 trashGuardedBy() 하나가 원천 — 꺼내기의 링크 검사와 같은 값을 읽는다
    String pointingKind = trashGuardedBy();
    if (toTrash && pointingKind != null) {
      int pointing = records.referrerCount(recordId, projectId, pointingKind);
      if (pointing > 0) {
        throw new MlaaException(
            ErrorCode.VALUE_CHECK_FAILED,
            "이 기능 영역을 가리키는 요구 "
                + pointing
                + "건이 있어 휴지통에 넣지 못합니다 — 그 요구를 다른 기능 영역으로 옮기거나 휴지통에 넣은 뒤 다시 하세요");
      }
    }
  }
}
