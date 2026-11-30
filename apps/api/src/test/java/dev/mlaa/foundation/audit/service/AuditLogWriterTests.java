package dev.mlaa.foundation.audit.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.ConfirmedActor;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.audit.mapper.AuditLogMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.PrincipalKind;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** 감사 쓰기 — 주체 · 연결 · 출처 · 근거를 넘기고, 거부는 바깥 트랜잭션이 끝난 뒤 따로 된 트랜잭션에 쓴다. */
class AuditLogWriterTests {
  private static final UUID ID = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private static final UUID CONNECTION = UUID.fromString("00000000-0000-7000-8000-000000000009");

  private final AuditLogMapper mapper = mock(AuditLogMapper.class);
  private final DbScope scope = mock(DbScope.class);
  private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
  private final TransactionStatus status = mock(TransactionStatus.class);
  private final AuditLogWriter writer = new AuditLogWriter(mapper, scope, manager);
  private final CurrentAccount human = CurrentAccount.humanSession(ID, ID, ID, ID, ID, "작업");

  @AfterEach
  void 정리() {
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  @Test
  void 거부는_바깥_트랜잭션이_끝난_뒤_따로_된_트랜잭션으로_쓴다() {
    when(manager.getTransaction(any())).thenReturn(status);
    TransactionSynchronizationManager.initSynchronization();

    writer.denied(
        ConfirmedActor.of(human), AuditEntry.of("P-REQ-WRITE", ID), DenyReason.VERSION_MISMATCH);

    // 바깥이 아직 열려 있는 동안에는 아무것도 쓰지 않는다 — 바깥이 잡은 잠금을 기다리지 않는다
    verifyNoInteractions(mapper, manager);
    var synchronizations = TransactionSynchronizationManager.getSynchronizations();
    assertThat(synchronizations).hasSize(1);
    TransactionSynchronizationManager.clearSynchronization();
    synchronizations.forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));

    var order = inOrder(manager, scope, mapper);
    order
        .verify(manager)
        .getTransaction(
            org.mockito.ArgumentMatchers.argThat((TransactionDefinition d) ->
                d.getPropagationBehavior() == TransactionDefinition.PROPAGATION_REQUIRES_NEW));
    order.verify(scope).organization(ID);
    order
        .verify(mapper)
        .insert(
            any(),
            org.mockito.ArgumentMatchers.eq(ID),
            org.mockito.ArgumentMatchers.eq(ID),
            org.mockito.ArgumentMatchers.isNull(),
            org.mockito.ArgumentMatchers.eq("웹"),
            org.mockito.ArgumentMatchers.eq("P-REQ-WRITE"),
            org.mockito.ArgumentMatchers.isNull(),
            org.mockito.ArgumentMatchers.eq(ID),
            org.mockito.ArgumentMatchers.isNull(),
            org.mockito.ArgumentMatchers.isNull(),
            org.mockito.ArgumentMatchers.eq("주체=사람 세션"),
            org.mockito.ArgumentMatchers.isNull(),
            org.mockito.ArgumentMatchers.eq("버전 불일치"),
            org.mockito.ArgumentMatchers.eq("버전 불일치"));
    order.verify(manager).commit(status);
  }

  @Test
  void 감사를_쓰지_못해도_원래_오류를_바꾸지_않도록_완료_뒤_실패는_삼켜_기록만_한다() {
    when(manager.getTransaction(any())).thenThrow(new IllegalStateException("연결 없음"));
    TransactionSynchronizationManager.initSynchronization();
    writer.denied(ConfirmedActor.of(human), AuditEntry.of("P-REQ-WRITE", ID), null);
    var synchronizations = TransactionSynchronizationManager.getSynchronizations();
    TransactionSynchronizationManager.clearSynchronization();
    synchronizations.forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));
    verify(mapper, never())
        .insert(
            any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(),
            any(), any());
  }

  @Test
  void 허용은_연결과_출처와_판과_근거를_그대로_넘긴다() {
    AuditActor agent = new AuditActor(ID, ID, PrincipalKind.PROJECT_CONNECTION, CONNECTION);
    writer.allowed(
        agent, AuditEntry.of("P-REQ-WRITE", ID).versions(2, 3).judged("할당=" + ID + ";역할판=4", 7));
    verify(mapper)
        .insert(
            any(),
            org.mockito.ArgumentMatchers.eq(ID),
            org.mockito.ArgumentMatchers.eq(ID),
            org.mockito.ArgumentMatchers.eq(CONNECTION),
            org.mockito.ArgumentMatchers.eq("MCP"),
            org.mockito.ArgumentMatchers.eq("P-REQ-WRITE"),
            org.mockito.ArgumentMatchers.isNull(),
            org.mockito.ArgumentMatchers.eq(ID),
            org.mockito.ArgumentMatchers.eq(2),
            org.mockito.ArgumentMatchers.eq(3),
            org.mockito.ArgumentMatchers.eq("주체=프로젝트 연결;할당=" + ID + ";역할판=4"),
            org.mockito.ArgumentMatchers.eq(7),
            org.mockito.ArgumentMatchers.eq("허용"),
            org.mockito.ArgumentMatchers.isNull());
  }

  @Test
  void 근거가_상한을_넘으면_잘라_쓰지_않고_쓰기_전에_실패한다() {
    org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> AuditEntry.of("P-REQ-WRITE", ID).judged("x".repeat(451), 1))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
