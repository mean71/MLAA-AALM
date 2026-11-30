package dev.mlaa.foundation.permission.mapper;

import dev.mlaa.global.port.AuthorizationPort.GrantBasis;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 권한 판정 — 끊지 않은 역할 할당이 그 행위를 허용하는가 */
@Mapper
public interface PermissionMapper {

  boolean allowed(
      @Param("accountId") UUID accountId,
      @Param("actionId") String actionId,
      @Param("projectId") @Nullable UUID projectId);

  /** 그 행위를 허용하는 할당 하나와 판정에 쓴 역할 버전. 없으면 null */
  @Nullable GrantBasis grant(
      @Param("accountId") UUID accountId,
      @Param("actionId") String actionId,
      @Param("projectId") @Nullable UUID projectId);

  /** 조직의 지금 권한 판 */
  @Nullable Integer authVersion(@Param("organizationId") UUID organizationId);
}
