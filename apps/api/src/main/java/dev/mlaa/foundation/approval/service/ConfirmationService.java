package dev.mlaa.foundation.approval.service;

import dev.mlaa.foundation.approval.domain.ConsumableApproval;
import dev.mlaa.foundation.approval.mapper.ApprovalMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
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

/**
 * 승인 소비의 공통 주인 — 역할 주기 · 거두기 · 바꾸기와 변경 요청 반영이 모두 여기를 지난다.
 *
 * <p>사람 세션이 아닌 주체는 사람이 만든 승인 번호를 들고 와도 소비하지 못한다. 지문은 서버가 입력에서 다시 계산한 값과만 맞춰 본다(지문이 없는 옛 승인은 입력이 있는
 * 행위에 쓰이지 않는다).
 */
@Service
public class ConfirmationService implements ConfirmationPort {
  private static final Duration APPROVAL_USABLE = Duration.ofMinutes(10);
  private static final String CHANGE_REQUEST = "변경 요청";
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
  public void verify(CurrentAccount current, @Nullable UUID approvalId, Binding binding) {
    check(current, approvalId, binding);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void consume(
      CurrentAccount current, @Nullable UUID approvalId, Binding binding, String requestKey) {
    UUID approval = check(current, approvalId, binding);
    if (mapper.consume(
            approval,
            current.organizationId(),
            binding.actionId(),
            requestKey,
            binding.targetId(),
            binding.targetVersion())
        != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 사용한 승인입니다");
    }
  }

  private UUID check(CurrentAccount current, @Nullable UUID approvalId, Binding binding) {
    if (!current.human()) {
      audit.denied(
          current, binding.actionId(), binding.targetId(), DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "사람이 직접 확인해야 하는 처리입니다").audited();
    }
    permissions.require(current, binding.actionId(), binding.projectId(), binding.targetId());
    ConsumableApproval row = approvalId == null ? null : mapper.consumable(approvalId);
    if (approvalId == null || row == null || !bound(current, row, binding)) {
      audit.denied(current, binding.actionId(), binding.targetId(), null);
      throw new MlaaException(
              ErrorCode.VALUE_CHECK_FAILED,
              binding.targetKind().equals(CHANGE_REQUEST)
                  ? "이 변경 요청의 승인을 다시 받아 주세요"
                  : "이 처리의 승인을 다시 받아 주세요")
          .audited();
    }
    return approvalId;
  }

  private boolean bound(CurrentAccount current, ConsumableApproval row, Binding binding) {
    UUID projectId = binding.projectId();
    return row.targetKind().equals(binding.targetKind())
        && Objects.equals(row.targetId(), binding.targetId())
        && row.targetVersion() == binding.targetVersion()
        && row.requesterId().equals(current.accountId())
        && row.accountId().equals(current.accountId())
        && row.linkId().equals(current.linkId())
        && row.activeLink()
        && row.scope().equals(projectId == null ? current.organizationId() : projectId)
        && row.actionId().equals(binding.actionId())
        && !row.used()
        && digestMatches(row.digest(), binding.inputs())
        && row.at().plus(APPROVAL_USABLE).isAfter(OffsetDateTime.now(clock));
  }

  /** 입력이 있는 행위는 저장된 지문과 서버가 다시 계산한 지문이 같아야 하고, 내용이 고정된 대상의 승인에는 지문이 없어야 한다. */
  private boolean digestMatches(@Nullable String stored, @Nullable Map<String, Object> inputs) {
    if (inputs == null) {
      return stored == null;
    }
    if (stored == null) {
      return false;
    }
    byte[] digest = hasher.plain(json.writeValueAsString(new TreeMap<>(inputs)));
    return CodeHasher.same(HexFormat.of().parseHex(stored), digest);
  }
}
