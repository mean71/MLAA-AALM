package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.spi.RequestLedger;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** 기록 쓰기의 순서와 트랜잭션 경계. 단계가 실패하면 뒤 단계를 호출하지 않는다. */
@Service
public class WriteTemplateService implements WriteTemplate {
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final RequestLedger ledger;
  private final TransactionTemplate transactions;

  public WriteTemplateService(
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      RequestLedger ledger,
      PlatformTransactionManager manager) {
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.ledger = ledger;
    this.transactions = new TransactionTemplate(manager);
  }

  @Override
  public <T> T execute(WriteCommand command, WriteStep<T> step) {
    return AuditLog.attempt(
        audit,
        command.current(),
        command.actionId(),
        command.targetId(),
        () ->
            Objects.requireNonNull(
                transactions.execute(status -> {
                  var current = command.current();
                  scope.organization(current.organizationId());
                  ledger.begin(command);
                  permissions.require(
                      current, command.actionId(), command.projectId(), command.targetId());
                  step.checkVersion();
                  step.validate();
                  T result = step.apply();
                  audit.allowed(
                      current.organizationId(),
                      current.accountId(),
                      command.actionId(),
                      step.targetId(result));
                  ledger.complete(command, result);
                  return result;
                })));
  }
}
