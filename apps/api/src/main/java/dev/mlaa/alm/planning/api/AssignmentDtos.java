package dev.mlaa.alm.planning.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 담당의 요청과 응답 */
public final class AssignmentDtos {

  private AssignmentDtos() {}

  /**
   * 담당 정하기 · 바꾸기 · 풀기 — 두 칸 모두 있어야 한다(값은 비울 수 있다).
   *
   * @param memberId 새 담당 구성원 — null이면 풀기
   * @param currentAssignmentId 내가 본 지금 담당 줄 — 없으면 null. 지금과 다르면 409
   */
  public record Write(
      @JsonProperty(value = "member_id", required = true) @Nullable UUID memberId,
      @JsonProperty(value = "current_assignment_id", required = true)
          @Nullable UUID currentAssignmentId) {}

  /**
   * 직접 담당 한 줄.
   *
   * @param id 담당 줄
   * @param targetId 담당하는 기록
   * @param memberId 담당 구성원
   */
  public record Assignment(
      UUID id,
      @JsonProperty("target_id") UUID targetId,
      @JsonProperty("member_id") UUID memberId) {}

  /**
   * 보이는 담당(계산).
   *
   * @param memberId 담당 구성원
   * @param sourceRecordId 담당을 가져온 기록(자기 자신 또는 소속 기능 영역)
   * @param inherited 물려받음 표지
   * @param canEdit 담당 구성원에 이어진 계정이 이 프로젝트의 작업을 고칠 수 있는가(계산) — 작업 목록과 작업의 담당 보기에서만 채우고 그 밖에는 보내지 않는다
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ShownAssignee(
      @JsonProperty("member_id") UUID memberId,
      @JsonProperty("source_record_id") UUID sourceRecordId,
      boolean inherited,
      @JsonProperty("can_edit") @Nullable Boolean canEdit) {

    public ShownAssignee(UUID memberId, UUID sourceRecordId, boolean inherited) {
      this(memberId, sourceRecordId, inherited, null);
    }
  }

  /**
   * 기록의 담당 — 없는 칸은 보내지 않는다.
   *
   * @param directAssignment 직접 담당
   * @param shownAssignee 보이는 담당 — 직접 담당이 있는데 비었으면 「담당 없음 — 재지정 필요」
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AssignmentView(
      @JsonProperty("direct_assignment") @Nullable Assignment directAssignment,
      @JsonProperty("shown_assignee") @Nullable ShownAssignee shownAssignee) {}
}
