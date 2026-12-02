package dev.mlaa.foundation.permission.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 역할 · 역할 할당 연산의 본문 형 */
public final class RoleGrantDtos {

  private RoleGrantDtos() {}

  /**
   * 역할 목록의 한 줄.
   *
   * @param id 역할
   * @param name 이름
   * @param version 지금 버전
   * @param roleClass 갈래
   * @param productRole 제품 기본 역할인가(조직이 고치지 못한다)
   * @param scope 이 역할이 통하는 범위 — 허용 행위의 범위가 하나일 때만(섞이면 비우고 actions를 본다)
   * @param grantable 내가 줄 수 있는 역할인가
   * @param actions 허용 행위
   * @param grantableActions 이 역할을 가진 계정이 남에게 줄 수 있는 행위
   * @param scopeKind 역할의 범위 종류(scope와 같은 값)
   * @param grantCount 유효 할당 수
   * @param accountCount 받은 계정 수
   * @param archivedAt 보관 시각
   * @param versionAt 지금 버전을 만든 때
   * @param versionByName 지금 버전을 만든 사람
   * @param editable 지금 계정이 고칠 수 있나
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RoleItem(
      UUID id,
      String name,
      int version,
      @JsonProperty("role_class") String roleClass,
      @JsonProperty("product_role") boolean productRole,
      @Nullable String scope,
      boolean grantable,
      List<RoleAction> actions,
      @JsonProperty("grantable_actions") List<String> grantableActions,
      @JsonProperty("scope_kind") @Nullable String scopeKind,
      @JsonProperty("grant_count") int grantCount,
      @JsonProperty("account_count") int accountCount,
      @JsonProperty("archived_at") @Nullable OffsetDateTime archivedAt,
      @JsonProperty("version_at") @Nullable OffsetDateTime versionAt,
      @JsonProperty("version_by_name") @Nullable String versionByName,
      boolean editable) {}

  /**
   * 역할의 허용 행위 하나.
   *
   * @param actionId 행위
   * @param scope 그 행위가 통하는 범위
   */
  public record RoleAction(@JsonProperty("action_id") String actionId, String scope) {}

  /**
   * 역할 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record RolePage(List<RoleItem> items, int total, int page, int size) {}

  /**
   * 역할 할당.
   *
   * @param subjectId 받는 계정
   * @param roleId 역할
   * @param roleVersion 화면이 본 역할 버전
   * @param scopeKind 범위
   * @param projectId 프로젝트 범위일 때
   * @param approvalId 승인(승인이 필요한 할당일 때)
   */
  public record GrantCreate(
      @JsonProperty("subject_id") @NotNull UUID subjectId,
      @JsonProperty("role_id") @NotNull UUID roleId,
      @JsonProperty("role_ver") @Min(1) int roleVersion,
      @JsonProperty("scope_kind") @NotBlank String scopeKind,
      @JsonProperty("scope_prj_id") @Nullable UUID projectId,
      @JsonProperty("approval_id") @Nullable UUID approvalId) {}

  /**
   * 회수.
   *
   * @param approvalId 승인(승인이 필요한 회수일 때)
   */
  public record GrantRevoke(@JsonProperty("approval_id") @Nullable UUID approvalId) {}

  /** 같은 계정의 역할과 범위를 바꾸기 위한 입력. */
  public record GrantReplace(
      @JsonProperty("role_id") @NotNull UUID roleId,
      @JsonProperty("role_ver") @Min(1) int roleVersion,
      @JsonProperty("scope_kind") @NotBlank String scopeKind,
      @JsonProperty("scope_prj_id") @Nullable UUID projectId,
      @JsonProperty("approval_id") @NotNull UUID approvalId) {}

  /**
   * 만들거나 바꾼 것.
   *
   * @param id ID
   * @param version 버전
   */
  public record Changed(UUID id, int version) {}

  /**
   * 역할 할당 목록의 한 줄.
   *
   * @param id 할당
   * @param subjectId 받은 계정
   * @param roleId 역할
   * @param roleVersion 할당 때의 역할 버전
   * @param scopeKind 범위
   * @param projectId 프로젝트 범위일 때
   * @param byId 준 계정
   * @param basisKind 근거의 갈래
   * @param state 유효 · 회수됨
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record GrantItem(
      UUID id,
      @JsonProperty("subject_id") UUID subjectId,
      @JsonProperty("role_id") UUID roleId,
      @JsonProperty("role_ver") int roleVersion,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("scope_prj_id") @Nullable UUID projectId,
      @JsonProperty("by_id") @Nullable UUID byId,
      @JsonProperty("basis_kind") String basisKind,
      String state) {}

  /**
   * 역할 할당 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record GrantPage(List<GrantItem> items, int total, int page, int size) {}
}
