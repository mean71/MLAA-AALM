package dev.mlaa.foundation.audit.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.mapper.AuditLogMapper;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.Ids;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 감사 기록 쓰기 — 부른 쪽의 트랜잭션 안에서만 돈다(따로 열지 않는다). */
@Service
class AuditLogWriter implements AuditLog {

  private final AuditLogMapper mapper;
  private final DbScope scope;

  AuditLogWriter(AuditLogMapper mapper, DbScope scope) {
    this.mapper = mapper;
    this.scope = scope;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void allowed(
      UUID organizationId, @Nullable UUID accountId, String actionId, @Nullable UUID targetId) {
    mapper.insert(Ids.next(), organizationId, accountId, actionId, targetId, "허용", null);
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void denied(
      UUID organizationId, UUID accountId, String actionId, @Nullable String reason) {
    scope.organization(organizationId);
    mapper.insert(Ids.next(), organizationId, accountId, actionId, null, "거부", reason);
  }
}
