package dev.mlaa.foundation.permission.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 행위 사전과 역할 만들기 · 고치기 · 보관 · 되살리기 · 영향 미리 보기의 본문 형 */
public final class RoleDefinitionDtos {

  private RoleDefinitionDtos() {}

  /**
   * 행위 하나 — 제품 기준 자료.
   *
   * @param id 행위(화면은 열쇠로만 쓴다)
   * @param name 이름
   * @param summary 한 줄 풀이
   * @param group 묶음
   * @param order 보이는 차례
   * @param actionClass 행위 종류
   * @param condition 제품이 정한 조건 글
   * @param scopeKinds 담길 수 있는 역할의 범위 종류
   * @param requires 함께 켜야 하는 행위
   * @param assignable 역할에 담을 수 있나
   * @param agentOk 에이전트가 받을 수 있나
   * @param directGrantable 계정에 직접 켤 수 있나
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ActionItem(
      String id,
      String name,
      @Nullable String summary,
      @Nullable String group,
      @Nullable Integer order,
      @JsonProperty("class") String actionClass,
      @Nullable String condition,
      @JsonProperty("scope_kinds") List<String> scopeKinds,
      List<String> requires,
      boolean assignable,
      @JsonProperty("agent_ok") boolean agentOk,
      @JsonProperty("direct_grantable") boolean directGrantable) {}

  /** 행위 사전 */
  public record ActionPage(List<ActionItem> items, int total) {}

  /**
   * 역할 만들기. 옛 납작한 칸(9판에서 쓰지 않음)은 함께 오면 거부하려고만 받는다.
   *
   * @param name 이름
   * @param roleClass 일반 · 승인 전용
   * @param scopeKind 조직 · 프로젝트
   * @param allowedActions 할 수 있음
   * @param grantableActions 남에게 줄 수 있음
   * @param approvalId 사람 승인
   */
  public record RoleCreate(
      @Nullable String name,
      @JsonProperty("role_class") @Nullable String roleClass,
      @JsonProperty("scope_kind") @Nullable String scopeKind,
      @JsonProperty("allowed_actions") @Nullable List<String> allowedActions,
      @JsonProperty("grantable_actions") @Nullable List<String> grantableActions,
      @JsonProperty("approval_id") @Nullable UUID approvalId,
      @JsonProperty("action_id") @Nullable Object actionId,
      @Nullable Object scope,
      @JsonProperty("role_grantable_action_action_id") @Nullable Object grantableActionId,
      @JsonProperty("role_grantable_action_scope") @Nullable Object grantableScope,
      @JsonProperty("class") @Nullable Object legacyClass,
      @Nullable Object digest,
      @JsonProperty("access_role_id") @Nullable Object accessRoleId) {

    /** 옛 칸이 하나라도 왔나 */
    public boolean legacy() {
      return actionId != null
          || scope != null
          || grantableActionId != null
          || grantableScope != null
          || legacyClass != null
          || digest != null
          || accessRoleId != null;
    }
  }

  /**
   * 역할 고치기(새 버전).
   *
   * @param baseVersion 내가 본 버전
   * @param name 이름(비우면 그대로)
   * @param allowedActions 할 수 있음 — 새 버전의 전체
   * @param grantableActions 남에게 줄 수 있음 — 새 버전의 전체
   * @param approvalId 사람 승인
   * @param impactFingerprint 영향 미리 보기의 지문
   */
  public record RoleUpdate(
      @JsonProperty("base_version") @Min(1) int baseVersion,
      @Nullable String name,
      @JsonProperty("allowed_actions") @Nullable List<String> allowedActions,
      @JsonProperty("grantable_actions") @Nullable List<String> grantableActions,
      @JsonProperty("approval_id") @Nullable UUID approvalId,
      @JsonProperty("impact_fingerprint") @Nullable String impactFingerprint,
      @JsonProperty("role_class") @Nullable String roleClass,
      @JsonProperty("scope_kind") @Nullable String scopeKind,
      @Nullable Object scope,
      @JsonProperty("role_grantable_action_scope") @Nullable Object grantableScope,
      @Nullable Object digest) {

    public boolean legacy() {
      return scope != null || grantableScope != null || digest != null;
    }
  }

  /** 보관 · 되살리기 */
  public record RoleVersionOnly(@JsonProperty("base_version") @Min(1) int baseVersion) {}

  /** 영향 미리 보기 요청 — 저장하려는 새 내용 전체 */
  public record PreviewRequest(
      @JsonProperty("role_id") @Nullable UUID roleId,
      @JsonProperty("base_version") @Nullable Integer baseVersion,
      @Nullable String name,
      @JsonProperty("role_class") @Nullable String roleClass,
      @JsonProperty("scope_kind") @Nullable String scopeKind,
      @JsonProperty("allowed_actions") @Nullable List<String> allowedActions,
      @JsonProperty("grantable_actions") @Nullable List<String> grantableActions,
      @Nullable Integer page,
      @Nullable Integer size) {}

  /** 요약 수 */
  public record PreviewSummary(
      @JsonProperty("grant_count") int grantCount,
      @JsonProperty("account_count") int accountCount,
      @JsonProperty("gaining_accounts") int gainingAccounts,
      @JsonProperty("losing_accounts") int losingAccounts,
      @JsonProperty("overflow_count") int overflowCount) {}

  /** 사람별 바뀌는 일 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record PreviewItem(
      @JsonProperty("account_id") UUID accountId,
      @JsonProperty("account_display") String accountDisplay,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("project_id") @Nullable UUID projectId,
      @JsonProperty("project_name") @Nullable String projectName,
      List<String> gained,
      List<String> lost) {}

  /** 더는 줄 수 없게 되는 할당 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record OverflowItem(
      @JsonProperty("grant_id") UUID grantId,
      @JsonProperty("account_display") String accountDisplay,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("project_id") @Nullable UUID projectId,
      @JsonProperty("project_name") @Nullable String projectName,
      String reason) {}

  /** 영향 미리 보기 결과 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Preview(
      @JsonProperty("role_id") @Nullable UUID roleId,
      @JsonProperty("current_version") int currentVersion,
      @JsonProperty("next_version") int nextVersion,
      PreviewSummary summary,
      @JsonProperty("added_actions") List<String> addedActions,
      @JsonProperty("removed_actions") List<String> removedActions,
      @JsonProperty("added_grantable") List<String> addedGrantable,
      @JsonProperty("removed_grantable") List<String> removedGrantable,
      @JsonProperty("org_wide_content") boolean orgWideContent,
      @JsonProperty("sensitive_widen") List<String> sensitiveWiden,
      @JsonProperty("self_widen") String selfWiden,
      List<PreviewItem> items,
      @JsonProperty("overflow_items") List<OverflowItem> overflowItems,
      int total,
      int page,
      int size,
      @JsonProperty("impact_fingerprint") String impactFingerprint) {}
}
