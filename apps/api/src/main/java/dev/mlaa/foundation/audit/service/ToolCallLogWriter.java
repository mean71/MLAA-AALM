package dev.mlaa.foundation.audit.service;

import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.ConfirmedActor;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.audit.mapper.ToolCallMapper;
import dev.mlaa.foundation.audit.toolcall.ToolCallLog;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.Ids;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 에이전트 접근 기록 — 늘 따로 된 트랜잭션에 쓰고 읽는다 */
@Service
class ToolCallLogWriter implements ToolCallLog {

  private final ToolCallMapper mapper;
  private final DbScope scope;
  private final AuditLog audit;

  ToolCallLogWriter(ToolCallMapper mapper, DbScope scope, AuditLog audit) {
    this.mapper = mapper;
    this.scope = scope;
    this.audit = audit;
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void write(Entry entry) {
    scope.organization(entry.organizationId());
    Target target = entry.target();
    mapper.insert(
        entry.organizationId(),
        Ids.next(),
        entry.connectionId(),
        entry.requestId(),
        entry.tool(),
        entry.actionId(),
        target == null ? null : target.recordId(),
        target == null ? null : target.version(),
        entry.at().atOffset(ZoneOffset.UTC),
        entry.result().label(),
        entry.returned().stream().map(Target::recordId).toList(),
        entry.returned().stream()
            .map(t -> Objects.requireNonNull(t.version(), "돌려준 기록의 버전"))
            .toList());
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
  public List<Call> since(UUID organizationId, Instant since) {
    scope.organization(organizationId);
    return mapper.since(organizationId, OffsetDateTime.ofInstant(since, ZoneOffset.UTC)).stream()
        .map(row -> new Call(row.connectionId(), row.tool(), row.at()))
        .toList();
  }

  @Override
  public void denied(
      CurrentAccount current,
      String actionId,
      @Nullable UUID targetId,
      Refusal refusal,
      @Nullable Integer sourceVersion) {
    audit.denied(
        ConfirmedActor.of(current),
        AuditEntry.of(actionId, targetId).judged(null, sourceVersion),
        reason(refusal));
  }

  private static DenyReason reason(Refusal refusal) {
    return switch (refusal) {
      case NOT_VISIBLE -> DenyReason.NOT_VISIBLE;
      case ACTION_NOT_PERMITTED -> DenyReason.ACTION_NOT_PERMITTED;
      case PERMISSION_VERSION_CHANGED -> DenyReason.PERMISSION_VERSION_CHANGED;
      case OUT_OF_SCOPE -> DenyReason.OUT_OF_SCOPE;
    };
  }
}
