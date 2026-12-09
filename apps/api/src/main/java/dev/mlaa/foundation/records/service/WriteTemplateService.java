package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.ConfirmedActor;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.spi.RequestLedger;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.AuthorizationPort.Judgement;
import dev.mlaa.global.port.ProjectStatePort;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 기록 쓰기의 순서와 트랜잭션 경계. 단계가 실패하면 뒤 단계를 호출하지 않는다.
 *
 * <p>감사의 주인은 이 틀 하나다 — 허용은 저장과 같은 트랜잭션에, 권한 거부 · 업무 검사 거부 · 버전 충돌은 트랜잭션 밖에서 한 번 남긴다(감사 쓰기가 바깥이 끝난 뒤
 * 따로 된 트랜잭션으로 넣는다). 권한은 감사 부작용 없는 판정으로 묻는다.
 *
 * <p>보관한 프로젝트의 쓰기는 권한 판정 바로 뒤에서 거부한다(같은 요청의 다시 보내기는 처음 결과를 돌려준다) — 이 틀을 지나는 쓰기는 모두 같은 판정을 받는다.
 */
@Service
public class WriteTemplateService implements WriteTemplate {
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final RequestLedger ledger;
  private final ProjectStatePort projects;
  private final TransactionTemplate transactions;

  public WriteTemplateService(
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      RequestLedger ledger,
      ProjectStatePort projects,
      PlatformTransactionManager manager) {
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.ledger = ledger;
    this.projects = projects;
    this.transactions = new TransactionTemplate(manager);
  }

  @Override
  public <T> T execute(WriteCommand command, WriteStep<T> step) {
    var current = command.current();
    AtomicReference<Judgement> judged = new AtomicReference<>();
    try {
      return Objects.requireNonNull(
          transactions.execute(status -> {
            scope.organization(current.organizationId());
            Class<T> resultType = step.resultType();
            T earlier = resultType == null ? null : ledger.begin(command, resultType);
            // 같은 요청이 다시 와도 권한은 지금 판정한다
            Judgement judgement =
                permissions.judge(current, command.actionId(), command.projectId());
            judged.set(judgement);
            if (!judgement.allowed()) {
              throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
            }
            if (earlier != null) {
              // 처음 결과를 그대로 — 저장도 감사도 다시 하지 않는다(효과는 처음 요청에서 이미 남았다)
              return earlier;
            }
            projects.requireWritable(command.projectId());
            step.checkVersion();
            step.validate();
            T result = step.apply();
            audit.allowed(
                AuditActor.of(current),
                AuditEntry.of(command.actionId(), step.targetId(result))
                    .versions(step.baseVersion(), step.newVersion(result))
                    .judged(
                        withNote(judgement.basis(), step.auditNote()), judgement.sourceVersion()));
            if (resultType != null) {
              ledger.complete(command, result);
            }
            return result;
          }));
    } catch (MlaaException e) {
      if (!e.isAudited()) {
        DenyReason reason = AuditLog.reasonOf(e.errorCode());
        Judgement judgement = judged.get();
        // 새 기록처럼 아직 없는 대상은 남기지 않고, 시도한 프로젝트를 대상으로 둔다 — 대상 없는 줄은 조직 사건으로 보이기 때문이다.
        UUID target = command.targetId() != null ? command.targetId() : command.projectId();
        AuditEntry entry =
            AuditEntry.of(command.actionId(), target)
                .versions(step.baseVersion(), null)
                .judged(
                    judgement == null ? null : judgement.basis(),
                    judgement == null ? null : judgement.sourceVersion());
        audit.denied(ConfirmedActor.of(current), entry, reason);
        e.audited();
      }
      throw e;
    }
  }

  /** 판정 근거 뒤에 처리 종류를 고정 키로 붙인다(버전이 생기지 않는 쓰기 — 휴지통으로 · 휴지통에서 꺼냄을 가르려고) */
  private static @Nullable String withNote(@Nullable String basis, @Nullable String note) {
    if (note == null) {
      return basis;
    }
    return basis == null ? "처리=" + note : basis + ";처리=" + note;
  }
}
