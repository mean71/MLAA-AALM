package dev.mlaa.foundation.permission.mapper;

import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.ActionRow;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.DependentGrant;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.HeldGrant;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.RoleHead;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.RoleListRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 행위 사전과 역할 정의(만들기 · 새 버전 · 보관 · 되살리기)와 역할 변경 영향 */
@Mapper
public interface RoleDefinitionMapper {

  /** 행위 전부 — 차례 → ID */
  List<ActionRow> actions();

  /** 보이는 역할(제품 기본 + 이 조직) — 받은 수와 지금 버전을 만든 때 · 사람 */
  List<RoleListRow> roles(@Param("includeArchived") boolean includeArchived);

  /** 고칠 역할 — 줄을 잠근다 */
  @Nullable RoleHead lockRole(@Param("roleId") UUID roleId);

  /** 보관하지 않은 이 조직 역할 · 제품 기본 역할의 지금 이름과 겹치나(앞뒤 빈칸 · 대소문자 무시) */
  boolean nameTaken(@Param("name") String name, @Param("exceptId") @Nullable UUID exceptId);

  /** 이 계정이 소유자(주인 역할의 유효 할당)인가 */
  boolean owner(@Param("accountId") UUID accountId);

  /** 역할 주기가 든 조직 범위 할당 하나가 wanted 전부를 남에게 줄 수 있음으로 덮나 */
  boolean fenceCovers(@Param("accountId") UUID accountId, @Param("wanted") List<String> wanted);

  /**
   * 이 역할에서 빼려는 행위 가운데, 내 역할 할당 하나가 「남에게 줄 수 있음」과 이 역할이 남의 계정에 쓰이는 범위를 혼자 덮지 못하는 것
   *
   * @param scopeKind 이 역할의 범위 종류
   */
  List<String> removalsBeyondCeiling(
      @Param("accountId") UUID accountId,
      @Param("roleId") UUID roleId,
      @Param("scopeKind") String scopeKind,
      @Param("removed") List<String> removed);

  /** 이 역할을 받은 계정이 나(자기 계정)인지, 나와 같은 사람의 다른 계정인지 — 없음 · 자기 계정 · 같은 사람의 다른 계정 */
  String holder(@Param("roleId") UUID roleId, @Param("accountId") UUID accountId);

  /** 이 역할의 유효 할당 */
  List<HeldGrant> heldGrants(@Param("roleId") UUID roleId);

  /** 그 계정이 그 범위에서 다른 유효 할당(이 역할 말고)으로 가진 행위 */
  List<String> otherActions(
      @Param("accountId") UUID accountId,
      @Param("roleId") UUID roleId,
      @Param("scopeKind") String scopeKind,
      @Param("projectId") @Nullable UUID projectId);

  /** 이 역할의 할당을 근거로 준 유효 할당 */
  List<DependentGrant> dependents(@Param("roleId") UUID roleId);

  void insertRole(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("roleClass") String roleClass);

  void insertVersion(
      @Param("roleId") UUID roleId,
      @Param("version") int version,
      @Param("organizationId") UUID organizationId,
      @Param("name") String name,
      @Param("byId") UUID byId,
      @Param("approvalId") UUID approvalId,
      @Param("selfWiden") String selfWiden);

  void insertAllowed(
      @Param("roleId") UUID roleId,
      @Param("version") int version,
      @Param("organizationId") UUID organizationId,
      @Param("actions") List<String> actions,
      @Param("scope") String scope,
      @Param("roleClass") String roleClass);

  void insertGrantable(
      @Param("roleId") UUID roleId,
      @Param("version") int version,
      @Param("organizationId") UUID organizationId,
      @Param("actions") List<String> actions,
      @Param("scope") String scope);

  int setVersion(@Param("roleId") UUID roleId, @Param("from") int from, @Param("to") int to);

  int archive(@Param("roleId") UUID roleId);

  int restore(@Param("roleId") UUID roleId);
}
