package dev.mlaa.foundation.permission.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 행위 사전 · 역할 정의 · 역할 영향 계산이 저장소에서 읽는 줄 */
public final class RoleDefinitionRows {

  private RoleDefinitionRows() {}

  /**
   * 행위 한 줄.
   *
   * @param scopeKinds 제품 기본 역할(주인 · 서비스 빼고)이 이 행위를 담은 범위 종류 — 쉼표로 이은 글(없으면 null)
   * @param directOk 계정에 직접 켤 수 있는 행위인가
   */
  public record ActionRow(
      String id,
      String name,
      @Nullable String summary,
      @Nullable String group,
      @Nullable Integer order,
      String actionClass,
      @Nullable String condition,
      boolean agentOk,
      @Nullable String scopeKinds,
      boolean directOk) {}

  /**
   * 역할 목록 한 줄.
   *
   * @param organizationId 비면 제품 기본 역할
   * @param scope 허용 행위의 범위가 하나면 그 범위(줄이 없으면 조직, 섞이면 null)
   */
  public record RoleListRow(
      UUID id,
      @Nullable UUID organizationId,
      String name,
      int version,
      String roleClass,
      @Nullable String scope,
      @Nullable OffsetDateTime archivedAt,
      OffsetDateTime versionAt,
      @Nullable String versionByName,
      int grantCount,
      int accountCount) {}

  /** 고칠 역할의 머리 — 잠근 채 읽는다 */
  public record RoleHead(
      UUID id,
      @Nullable UUID organizationId,
      String roleClass,
      int version,
      @Nullable OffsetDateTime archivedAt,
      String name,
      @Nullable String scope) {}

  /** 역할을 받은 유효 할당 하나와 그 계정 표시 */
  public record HeldGrant(
      UUID grantId,
      UUID subjectId,
      String scopeKind,
      @Nullable UUID projectId,
      @Nullable String projectName,
      String accountDisplay) {}

  /** 이 역할의 할당을 근거로 준 유효 할당 하나 — 그 할당의 역할 종류와 함께 */
  public record DependentGrant(
      UUID grantId,
      UUID targetRoleId,
      int targetVersion,
      String targetClass,
      String scopeKind,
      @Nullable UUID projectId,
      @Nullable String projectName,
      String accountDisplay) {}
}
