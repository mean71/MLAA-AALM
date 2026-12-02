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
import java.util.Set;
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

  /** 역할로 주지 않고 자기 계정에만 하는 행위 — 역할 판정 대신 승인이 이 계정 · 연결에 묶였는지로 본다 */
  private static final Set<String> SELF_ACTIONS = Set.of("P-AUTH-METHOD");

  private final ApprovalMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final Clock clock;
  private static final JsonMapper JSON = JsonMapper.builder().build();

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
    check(current, approvalId, binding, true);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void verifyExceptInputs(
      CurrentAccount current, @Nullable UUID approvalId, Binding binding) {
    check(current, approvalId, binding, false);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void verifyInputs(CurrentAccount current, UUID approvalId, Binding binding) {
    Map<String, Object> inputs = Objects.requireNonNull(binding.inputs(), "다시 계산한 입력");
    ConsumableApproval row = mapper.consumable(approvalId);
    if (row == null || !digestMatches(row.digest(), inputs)) {
      audit.denied(current, binding.actionId(), binding.targetId(), DenyReason.VERSION_MISMATCH);
      String field = inputs.size() == 1 ? "/" + inputs.keySet().iterator().next() : "/";
      throw MlaaException.field(ErrorCode.VERSION_CONFLICT, field, "영향 범위가 바뀌었습니다 — 다시 보고 승인해 주세요")
          .audited();
    }
  }

  /** 입력의 지문 — 열쇠 차례로 정렬한 JSON의 해시. 승인 화면 열기가 저장하는 값과 소비가 대조하는 값이 같은 꼴이다 */
  public static byte[] inputsDigest(CodeHasher hasher, Map<String, Object> inputs) {
    return hasher.plain(JSON.writeValueAsString(new TreeMap<>(inputs)));
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void consume(
      CurrentAccount current, @Nullable UUID approvalId, Binding binding, String requestKey) {
    UUID approval = check(current, approvalId, binding, true);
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

  private UUID check(
      CurrentAccount current, @Nullable UUID approvalId, Binding binding, boolean withInputs) {
    if (!current.human()) {
      audit.denied(
          current, binding.actionId(), binding.targetId(), DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "사람이 직접 확인해야 하는 처리입니다").audited();
    }
    if (!SELF_ACTIONS.contains(binding.actionId())) {
      permissions.require(current, binding.actionId(), binding.projectId(), binding.targetId());
    }
    ConsumableApproval row = approvalId == null ? null : mapper.consumable(approvalId);
    if (approvalId == null || row == null || !bound(current, row, binding, withInputs)) {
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

  private boolean bound(
      CurrentAccount current, ConsumableApproval row, Binding binding, boolean withInputs) {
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
        && (!withInputs || digestMatches(row.digest(), binding.inputs()))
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
    byte[] digest = inputsDigest(hasher, inputs);
    return CodeHasher.same(HexFormat.of().parseHex(stored), digest);
  }
}
