package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.service.WriteTemplateService;
import dev.mlaa.foundation.records.spi.RequestLedger;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;

/** 쓰기 순서·앞 단계 실패 시 중단·기존 트랜잭션 참여를 검증한다. */
class WriteTemplateRulesTests {
  private final UUID id = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private final CurrentAccount current = CurrentAccount.humanSession(id, id, id, id, id, "작업");
  private final WriteCommand command =
      new WriteCommand(
          current, id, "P-REQ-WRITE", id, RequestLedgerPort.Key.of("request-key", "write", 200));
  private final AuthorizationPort permissions = mock(AuthorizationPort.class);
  private final AuditLog audit = mock(AuditLog.class);
  private final DbScope scope = mock(DbScope.class);
  private final RequestLedger ledger = mock(RequestLedger.class);
  private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
  private final TransactionStatus status = mock(TransactionStatus.class);
  private final List<String> visited = new ArrayList<>();
  private final IllegalStateException failure = new IllegalStateException("단계 실패");

  private WriteTemplateService service(String failAt) {
    when(manager.getTransaction(any())).thenReturn(status);
    doAnswer(
            invocation -> {
              stage("permission", failAt);
              return new AuthorizationPort.Judgement(true, null, 1);
            })
        .when(permissions)
        .judge(current, command.actionId(), id);
    doAnswer(
            invocation -> {
              stage("audit", failAt);
              return null;
            })
        .when(audit)
        .allowed(any(AuditActor.class), any(AuditEntry.class));
    return new WriteTemplateService(
        permissions,
        audit,
        scope,
        ledger,
        mock(dev.mlaa.global.port.ProjectStatePort.class),
        manager);
  }

  private void stage(String name, String failAt) {
    visited.add(name);
    if (name.equals(failAt)) {
      throw failure;
    }
  }

  private WriteStep<UUID> step(String failAt) {
    return new WriteStep<>() {
      @Override
      public void validate() {
        stage("validation", failAt);
      }

      @Override
      public void checkVersion() {
        stage("version", failAt);
      }

      @Override
      public UUID apply() {
        stage("save", failAt);
        return id;
      }

      @Override
      public UUID targetId(UUID result) {
        return result;
      }

      @Override
      public Class<UUID> resultType() {
        return UUID.class;
      }
    };
  }

  @Test
  void 공통_순서로_저장하고_감사와_원장_완료_뒤_커밋한다() {
    assertThat(service("").execute(command, step(""))).isEqualTo(id);
    assertThat(visited).containsExactly("permission", "version", "validation", "save", "audit");
    var order = org.mockito.Mockito.inOrder(manager, scope, ledger, permissions, audit);
    order.verify(manager).getTransaction(any());
    order.verify(scope).organization(id);
    order.verify(ledger).begin(command, UUID.class);
    order.verify(permissions).judge(current, command.actionId(), id);
    order
        .verify(audit)
        .allowed(
            eq(AuditActor.of(current)),
            argThat(entry ->
                entry.actionId().equals(command.actionId())
                    && id.equals(entry.targetId())
                    && entry.sourceVersion() == 1));
    order.verify(ledger).complete(command, id);
    order.verify(manager).commit(status);
    var definition = ArgumentCaptor.forClass(TransactionDefinition.class);
    verify(manager).getTransaction(definition.capture());
    assertThat(definition.getValue().getPropagationBehavior())
        .isEqualTo(TransactionDefinition.PROPAGATION_REQUIRED);
  }

  @ParameterizedTest
  @ValueSource(strings = {"permission", "version", "validation", "save", "audit"})
  void 실패하면_뒤_단계를_호출하지_않고_되돌린다(String failAt) {
    assertThatThrownBy(() -> service(failAt).execute(command, step(failAt))).isSameAs(failure);
    List<String> stages = List.of("permission", "version", "validation", "save", "audit");
    assertThat(visited).containsExactlyElementsOf(stages.subList(0, stages.indexOf(failAt) + 1));
    verify(manager).rollback(status);
    verify(manager, never()).commit(any());
    verify(ledger, never()).complete(any(), any());
  }
}
