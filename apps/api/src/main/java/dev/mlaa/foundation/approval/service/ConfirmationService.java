package dev.mlaa.foundation.approval.service;

import dev.mlaa.foundation.approval.domain.ConsumableApproval;
import dev.mlaa.foundation.approval.mapper.ApprovalMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** 기존 승인 사용 기한과 조건부 사용 행 추가로 관리 쓰기의 승인을 소비한다. */
@Service
public class ConfirmationService implements ConfirmationPort {
  private static final Duration APPROVAL_USABLE = Duration.ofMinutes(10);
  private final ApprovalMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final Clock clock;
  private final JsonMapper json = JsonMapper.builder().build();

  ConfirmationService(
      ApprovalMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      CodeHasher hasher,
      Clock clock) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.hasher = hasher;
    this.clock = clock;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void consume(
      CurrentAccount current,
      @Nullable UUID approvalId,
      String actionId,
      String targetKind,
      @Nullable UUID targetId,
      int targetVersion,
      @Nullable UUID projectId,
      Map<String, Object> inputs,
      String requestKey) {
    permissions.require(current, actionId, projectId, targetId);
    ConsumableApproval row = approvalId == null ? null : mapper.consumable(approvalId);
    byte[] digest = hasher.plain(json.writeValueAsString(new TreeMap<>(inputs)));
    if (row == null
        || !row.targetKind().equals(targetKind)
        || !Objects.equals(row.targetId(), targetId)
        || row.targetVersion() != targetVersion
        || !row.requesterId().equals(current.accountId())
        || !row.accountId().equals(current.accountId())
        || !row.linkId().equals(current.linkId())
        || !row.activeLink()
        || !row.scope().equals(projectId == null ? current.organizationId() : projectId)
        || !row.actionId().equals(actionId)
        || row.used()
        || row.digest() == null
        || !CodeHasher.same(HexFormat.of().parseHex(row.digest()), digest)
        || !row.at().plus(APPROVAL_USABLE).isAfter(OffsetDateTime.now(clock))) {
      audit.denied(current.organizationId(), current.accountId(), actionId, targetId, null);
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 처리의 승인을 다시 받아 주세요").audited();
    }
    if (mapper.consume(
            approvalId, current.organizationId(), actionId, requestKey, targetId, targetVersion)
        != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 사용한 승인입니다");
    }
  }
}
