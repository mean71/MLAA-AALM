package dev.mlaa.foundation.approval.service;

import dev.mlaa.foundation.approval.domain.ApprovalTarget;
import dev.mlaa.foundation.approval.domain.ChallengeRow;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalCreate;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalItem;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalPage;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.Approved;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.Challenge;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ChallengeCreate;
import dev.mlaa.foundation.approval.mapper.ApprovalMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PasskeyPort;
import dev.mlaa.global.common.PermissionPort;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 사람 승인 — 승인 화면을 열 때 도전값을 대상 버전과 묶어 두고, 그 도전값에 대한 패스키 서명이 올 때만 승인으로 기록한다.
 *
 * <p>승인은 업무 계정으로만 한다. 도전값은 한 번만 쓰이고, 요청한 계정만 쓸 수 있으며, 화면을 연 뒤 기록이 바뀌었으면(버전이 올랐으면) 승인되지 않는다. 승인은 그
 * 버전에만 붙는다 — 승인 뒤의 바꿈은 변경 요청으로만.
 */
@Service
public class ApprovalService {

  static final String ACTION = "P-BASELINE-CHANGE";
  private static final Duration CHALLENGE_LIFETIME = Duration.ofMinutes(5);
  private static final Set<String> RECORD_KINDS = Set.of("요구", "기록(종류 무관)");

  private final ApprovalMapper mapper;
  private final PermissionPort permissions;
  private final PasskeyPort passkeys;
  private final AuditLog audit;
  private final DbScope scope;
  private final Clock clock;
  private final JsonMapper json = JsonMapper.builder().build();

  ApprovalService(
      ApprovalMapper mapper,
      PermissionPort permissions,
      PasskeyPort passkeys,
      AuditLog audit,
      DbScope scope,
      Clock clock) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.passkeys = passkeys;
    this.audit = audit;
    this.scope = scope;
    this.clock = clock;
  }

  @Transactional
  public Challenge open(CurrentAccount current, ChallengeCreate request) {
    scope.organization(current.organizationId());
    if (!RECORD_KINDS.contains(request.targetKind())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "아직 승인하지 않는 대상입니다");
    }
    ApprovalTarget target = approvable(current, request.targetId(), request.targetVersion());
    PasskeyPort.Started started = passkeys.start(current);
    mapper.insertChallenge(
        HexFormat.of().parseHex(started.challenge()),
        current.organizationId(),
        target.recordId(),
        target.latestVersion(),
        current.accountId(),
        target.projectId());
    return new Challenge(
        started.challenge(), started.expiresAt(), json.readTree(started.publicKeyJson()));
  }

  @Transactional
  public Approved approve(CurrentAccount current, ApprovalCreate request) {
    scope.organization(current.organizationId());
    byte[] challenge;
    try {
      challenge = HexFormat.of().parseHex(request.challengeId());
    } catch (IllegalArgumentException e) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "도전값의 꼴이 아닙니다");
    }
    ChallengeRow row = mapper.challengeForUpdate(challenge);
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (row == null
        || row.usedAt() != null
        || !row.requesterId().equals(current.accountId())
        || row.issuedAt().plus(CHALLENGE_LIFETIME).isBefore(now)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인 화면을 다시 열어 주세요");
    }
    // 실행 직전에 다시 판정한다 — 화면을 연 뒤 기록이나 권한이 바뀌었으면 승인하지 않는다
    ApprovalTarget target = approvable(current, row.targetId(), row.targetVersion());
    if (!passkeys.confirm(
        current, request.challengeId(), json.writeValueAsString(request.credential()))) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "패스키 확인에 실패했습니다");
    }
    UUID approvalId = Ids.next();
    boolean self = target.authorId().equals(current.accountId());
    mapper.insertApproval(
        approvalId,
        current.organizationId(),
        challenge,
        current.linkId(),
        target.latestVersion(),
        self,
        ACTION,
        mapper.basisGrant(current.accountId(), ACTION, target.projectId()),
        request.confirmBasis());
    mapper.markChallengeUsed(challenge);
    if (mapper.markApproved(target.recordId(), target.latestVersion(), approvalId) != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 승인된 버전입니다");
    }
    audit.allowed(current.organizationId(), current.accountId(), ACTION, target.recordId());
    return new Approved(approvalId, now, self);
  }

  /** 지금 승인할 수 있는 대상인지 본다 — 볼 수 없으면 없는 것으로, 할 수 없으면 까닭과 함께 */
  private ApprovalTarget approvable(CurrentAccount current, UUID recordId, int version) {
    ApprovalTarget target = mapper.target(recordId);
    if (target == null || !permissions.allowed(current, "P-VIEW-CONTENT", target.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (!current.kind().equals("작업")) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "업무 기록의 승인은 업무 계정으로 합니다");
    }
    permissions.require(current, ACTION, target.projectId());
    if (!target.approvable() || target.trashed()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인할 수 없는 기록입니다");
    }
    if (target.latestVersion() != version) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
    if (target.approved()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 승인된 버전입니다");
    }
    return target;
  }

  @Transactional(readOnly = true)
  public ApprovalPage list(CurrentAccount current, UUID recordId) {
    scope.organization(current.organizationId());
    ApprovalTarget target = mapper.target(recordId);
    if (target == null || !permissions.allowed(current, "P-VIEW-CONTENT", target.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    List<ApprovalItem> items =
        mapper.approvals(recordId).stream()
            .map(row ->
                new ApprovalItem(
                    row.id(),
                    "패스키(같은 패스키 재확인)",
                    row.targetVersion(),
                    row.actionId(),
                    row.basisGrantId(),
                    row.self(),
                    row.at(),
                    row.accountId()))
            .toList();
    return new ApprovalPage(items, items.size(), 1, Math.max(items.size(), 1));
  }
}
