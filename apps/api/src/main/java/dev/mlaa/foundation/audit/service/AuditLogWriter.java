package dev.mlaa.foundation.audit.service;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.ConfirmedActor;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.audit.mapper.AuditLogMapper;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.RedactedFailure;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 성공 감사는 본 처리에 참여하고, 거부·조직 밖 사건은 독립 트랜잭션에 쓴다.
 *
 * <p>거부 감사는 바깥 트랜잭션이 끝난(되돌려진) 뒤에 쓴다 — 바깥이 잡은 줄 잠금과 감사의 외래 키 검사가 서로 기다리지 않는다.
 */
@Service
class AuditLogWriter implements AuditLog {

  private static final Logger log = LoggerFactory.getLogger(AuditLogWriter.class);
  private static final String ALLOWED = "허용";
  private static final String DENIED = "거부";
  private static final String VERSION_MISMATCH = "버전 불일치";
  private static final String SERVER_STATE = "서버 상태";
  private static final Set<String> INSTALL_EVENTS =
      Set.of("운영 조직 준비", "첫 서비스 관리자 발급", "첫 서비스 관리자 링크 다시 보냄");

  private final AuditLogMapper mapper;
  private final DbScope scope;
  private final TransactionTemplate separate;

  AuditLogWriter(AuditLogMapper mapper, DbScope scope, PlatformTransactionManager manager) {
    this.mapper = mapper;
    this.scope = scope;
    this.separate = new TransactionTemplate(manager);
    this.separate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void allowed(AuditActor actor, AuditEntry entry) {
    insert(actor, entry, ALLOWED, null);
  }

  @Override
  public void denied(ConfirmedActor actor, AuditEntry entry, @Nullable DenyReason reason) {
    String decision = reason == DenyReason.VERSION_MISMATCH ? VERSION_MISMATCH : DENIED;
    Runnable write =
        () ->
            separate.executeWithoutResult(status -> {
              scope.organization(actor.actor().organizationId());
              insert(actor.actor(), entry, decision, reason);
            });
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      write.run();
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCompletion(int status) {
            try {
              write.run();
            } catch (RuntimeException e) {
              // 원래 오류 응답은 그대로 두고, 감사를 남기지 못한 것은 서버 오류로 드러낸다
              log.error("거부 감사를 남기지 못했다 — 행위 {}", entry.actionId(), RedactedFailure.of(e));
            }
          }
        });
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

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void signupCodeLimitReached() {
    mapper.signupCodeLimitReached(Ids.next());
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void serverAllowed(UUID organizationId, AuditEntry entry) {
    mapper.insert(
        Ids.next(),
        organizationId,
        null,
        null,
        SERVER_STATE,
        entry.actionId(),
        entry.targetKind(),
        entry.targetId(),
        entry.fromVersion(),
        entry.toVersion(),
        entry.basis() == null ? "주체=서버" : "주체=서버;" + entry.basis(),
        entry.sourceVersion(),
        ALLOWED,
        null);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void installEvent(
      String kind, UUID target, @Nullable UUID activationCodeId, String basis) {
    if (!INSTALL_EVENTS.contains(kind)) {
      throw new IllegalArgumentException("설치 명령의 사건 종류가 아니다: " + kind);
    }
    mapper.installEvent(Ids.next(), kind, target, activationCodeId, basis);
  }

  private void insert(
      AuditActor actor, AuditEntry entry, String decision, @Nullable DenyReason reason) {
    String principal = "주체=" + actor.principalKind().label();
    String basis = entry.basis() == null ? principal : principal + ";" + entry.basis();
    mapper.insert(
        Ids.next(),
        actor.organizationId(),
        actor.accountId(),
        actor.connectionId(),
        actor.origin(),
        entry.actionId(),
        entry.targetKind(),
        entry.targetId(),
        entry.fromVersion(),
        entry.toVersion(),
        basis,
        entry.sourceVersion(),
        decision,
        reason == null ? null : reason.label());
  }
}
