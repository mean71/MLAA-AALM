package dev.mlaa.foundation.permission.mapper;

import dev.mlaa.foundation.permission.domain.GrantTarget;
import dev.mlaa.foundation.permission.domain.RoleActionRow;
import dev.mlaa.foundation.permission.domain.RoleRow;
import dev.mlaa.global.port.AuthorizationPort.GrantBasis;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 역할과 역할 할당 */
@Mapper
public interface RoleGrantMapper {

  /** 보이는 역할 전부(제품 기본 역할 + 이 조직의 역할) */
  List<RoleRow> roles();

  @Nullable RoleRow role(@Param("roleId") UUID roleId);

  /** 받는 계정의 종류(없으면 null — 다른 조직의 계정은 보이지 않는다) */
  @Nullable String accountKind(@Param("accountId") UUID accountId);

  boolean projectExists(@Param("projectId") UUID projectId);

  /** 이 계정의 끊지 않은 할당 가운데 그 범위에서 역할 할당 행위를 허용하는 것 하나 */
  @Nullable UUID grantingBasis(
      @Param("accountId") UUID accountId,
      @Param("projectId") @Nullable UUID projectId,
      @Param("actionId") String actionId);

  @Nullable GrantBasis delegationBasis(
      @Param("accountId") UUID accountId,
      @Param("roleId") UUID roleId,
      @Param("scopeKind") String scopeKind,
      @Param("projectId") @Nullable UUID projectId);

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("subjectId") UUID subjectId,
      @Param("roleId") UUID roleId,
      @Param("roleVersion") int roleVersion,
      @Param("roleClass") String roleClass,
      @Param("scopeKind") String scopeKind,
      @Param("projectId") @Nullable UUID projectId,
      @Param("grantorId") UUID grantorId,
      @Param("basisGrantId") UUID basisGrantId,
      @Param("basisVersion") int basisVersion,
      @Param("approvalId") @Nullable UUID approvalId,
      @Param("replaces") @Nullable UUID replaces);

  List<GrantTarget> grants();

  /** 할당 한 줄 — 추가만 되는 표라 잠그지 않는다(회수 줄의 기본 키가 할당마다 하나를 지킨다) */
  @Nullable GrantTarget grant(@Param("grantId") UUID grantId);

  int insertRevocation(
      @Param("grantId") UUID grantId,
      @Param("organizationId") UUID organizationId,
      @Param("byId") UUID byId,
      @Param("basisGrantId") UUID basisGrantId,
      @Param("approvalId") @Nullable UUID approvalId);

  /** 권한이 바뀌었음을 알린다 — 조직 권한 버전을 올린다 */
  void bumpAuthzVersion(@Param("organizationId") UUID organizationId);

  /** 그 역할 버전의 허용 행위 */
  List<RoleActionRow> roleActions(@Param("roleId") UUID roleId, @Param("version") int version);

  /** 그 역할 버전을 가진 계정이 남에게 줄 수 있는 행위 */
  List<String> grantableActions(@Param("roleId") UUID roleId, @Param("version") int version);
}
