package dev.mlaa.foundation.permission.mapper;

import dev.mlaa.global.port.AuthorizationPort.GrantBasis;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 권한 판정 — 계정의 유효 행위(끊지 않은 역할 할당이 허용하는 행위와 계정에 직접 켠 행위)에 그 행위가 있는가 */
@Mapper
public interface PermissionMapper {

  boolean allowed(
      @Param("accountId") UUID accountId,
      @Param("actionId") String actionId,
      @Param("projectId") @Nullable UUID projectId);

  /** 그 행위를 허용하는 줄 하나(역할 할당이면 판정에 쓴 역할 버전도, 직접 허용이면 그 표지). 없으면 null */
  @Nullable GrantBasis grant(
      @Param("accountId") UUID accountId,
      @Param("actionId") String actionId,
      @Param("projectId") @Nullable UUID projectId);

  /** 행위가 「에이전트가 받을 수 있음」과 「MCP 도구로 부를 수 있음」을 모두 갖는가 */
  boolean agentCallable(@Param("actionId") String actionId);

  /** 조직의 지금 권한 판 */
  @Nullable Integer authVersion(@Param("organizationId") UUID organizationId);
}
