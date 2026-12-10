package dev.mlaa.alm.planning.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import dev.mlaa.alm.planning.api.AssignmentDtos.ShownAssignee;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 작업(WBS 요소) · 의존 · 다음 작업의 응답과 요청 */
public final class WorkDtos {

  private WorkDtos() {}

  /**
   * 가리키는 기록.
   *
   * @param version 버전(의존의 앞 작업이면 걸 때의 버전, 연결된 요구면 이을 때 본 버전)
   * @param title 지금 제목(연결된 요구에만 — 없으면 보내지 않음)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RecordRef(UUID id, String no, int version, @Nullable String title) {}

  /**
   * 작업 한 줄 — 없는 칸은 보내지 않는다.
   *
   * @param state 초안 · 승인 · 승인 뒤 고침(계산)
   * @param status 보이는 작업 상태(계산)
   * @param wbsNo WBS 번호(계층 번호 — 계산)
   * @param phase 물려받은 단계(계산 — 맨 위 작업의 값. 맨 위 작업이 비웠으면 빔)
   * @param accountId 지금 버전을 저장한 계정
   * @param assignee 보이는 담당(없으면 빔)
   * @param predecessors 앞 작업(끊지 않은 의존 — 앞 작업의 WBS 번호 차례)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record WorkItem(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      String status,
      @JsonProperty("wbs_no") String wbsNo,
      @Nullable String phase,
      @JsonProperty("linked_requirements") List<RecordRef> linkedRequirements,
      @JsonProperty("acc_id") UUID accountId,
      boolean recheck,
      @JsonProperty("updated_at") OffsetDateTime updatedAt,
      @JsonProperty("actual_start") @Nullable OffsetDateTime actualStart,
      @JsonProperty("actual_end") @Nullable OffsetDateTime actualEnd,
      boolean overdue,
      @JsonProperty("children_done") int childrenDone,
      @JsonProperty("children_left") int childrenLeft,
      @Nullable ShownAssignee assignee,
      List<WorkPredecessor> predecessors) {}

  /**
   * 작업 줄의 앞 작업 하나.
   *
   * @param wbsNo 앞 작업의 WBS 번호(계산)
   * @param kind 의존 종류 — 같은 앞 작업에 종류가 다른 의존이 둘이면 줄도 둘
   */
  public record WorkPredecessor(UUID id, @JsonProperty("wbs_no") String wbsNo, String kind) {}

  public record WorkItemPage(List<WorkItem> items, int total, int page, int size) {}

  /**
   * 의존 한 줄 — 뒤 작업이 앞 작업을 기다린다.
   *
   * @param afterStatus 뒤 작업의 보이는 상태(계산)
   * @param beforeDone 앞 작업의 완료 여부
   * @param endedAt 끊은 시각(걸려 있으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record WorkDependency(
      UUID id,
      String kind,
      RecordRef after,
      RecordRef before,
      @JsonProperty("before_done") boolean beforeDone,
      @JsonProperty("ended_at") @Nullable OffsetDateTime endedAt,
      @JsonProperty("after_name") @Nullable String afterName,
      @JsonProperty("after_status") String afterStatus,
      @JsonProperty("before_name") @Nullable String beforeName) {}

  public record WorkDependencyPage(List<WorkDependency> items, int total, int page, int size) {}

  /**
   * 의존 잇기 — 경로의 작업(뒤 작업)이 앞 작업을 기다린다.
   *
   * @param beforeId 앞 작업
   * @param kind 의존 종류
   * @param baseVersion 뒤 작업의 내가 본 버전
   */
  public record DependencyCreate(
      @JsonProperty(value = "before_id", required = true) UUID beforeId,
      @JsonProperty(required = true) String kind,
      @JsonProperty(value = "base_version", required = true) int baseVersion) {}

  /**
   * 의존 끊기.
   *
   * @param baseVersion 뒤 작업의 내가 본 버전
   */
  public record DependencyEnd(
      @JsonProperty(value = "base_version", required = true) int baseVersion) {}

  public record DependencyCreated(UUID id) {}

  public record DependencyEnded(UUID id, @JsonProperty("ended_at") OffsetDateTime endedAt) {}

  /**
   * 다음 작업 한 줄.
   *
   * @param moscow 연결된 요구의 MoSCoW 우선순위(연결된 요구가 없으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record NextWorkItem(UUID id, int version, String name, @Nullable String moscow) {}

  public record NextWorkPage(List<NextWorkItem> items, int total, int page, int size) {}

  /**
   * 작업 하나의 진행 상태와 기다리는 이유.
   *
   * @param waiting 기다리는 것 한 줄(기다리지 않으면 빔)
   * @param waitingKind 앞 작업 · 사람의 판단
   * @param approvalKind 승인 필요의 종류(승인 필요일 때)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record WorkStatus(
      String status,
      @Nullable String waiting,
      @JsonProperty("waiting_kind") @Nullable String waitingKind,
      @JsonProperty("approval_kind") @Nullable String approvalKind) {}
}
