package dev.mlaa.foundation.audit.mapper;

import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 감사 기록 — 넣기만 한다 */
@Mapper
public interface AuditLogMapper {

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") @Nullable UUID accountId,
      @Param("actionId") String actionId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("decision") String decision,
      @Param("reason") @Nullable String reason);
}
