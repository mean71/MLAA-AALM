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

/** 성공 감사는 본 처리에 참여하고, 거부·조직 밖 사건은 독립 트랜잭션에 쓴다. */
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
    denied(organizationId, accountId, actionId, null, reason);
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void denied(
      UUID organizationId,
      UUID accountId,
      String actionId,
      @Nullable UUID targetId,
      @Nullable String reason) {
    scope.organization(organizationId);
    mapper.insert(Ids.next(), organizationId, accountId, actionId, targetId, "거부", reason);
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void unknownLoginDenied() {
    mapper.unknownLoginDenied(Ids.next());
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void signupLimitReached() {
    mapper.signupLimitReached(Ids.next());
  }
}
