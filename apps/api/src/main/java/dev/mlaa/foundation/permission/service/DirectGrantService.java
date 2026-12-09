package dev.mlaa.foundation.permission.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.permission.domain.DirectGrantRow;
import dev.mlaa.foundation.permission.dto.DirectGrantDtos.DirectGrantCreate;
import dev.mlaa.foundation.permission.dto.DirectGrantDtos.DirectGranted;
import dev.mlaa.foundation.permission.mapper.DirectGrantMapper;
import dev.mlaa.foundation.permission.mapper.RoleGrantMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.DirectGrantPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 계정에 직접 켜는 권한 — 역할 할당과 따로, 계정 하나에 행위 하나를 범위와 함께 켜고 끈다.
 *
 * <p>켤 수 있는 행위는 제품 기준 자료의 「직접 켤 수 있음」뿐이다. 켜는 사람의 역할 할당 하나가 역할 주기 권한을 갖고, 그 행위를 「남에게 줄 수 있음」에 갖고, 켤
 * 범위를 혼자 덮을 때만 켠다 — 그 할당이 근거로 남는다. 직접 허용은 「할 수 있음」만 준다: 근거를 찾을 때 직접 허용은 읽지 않는다. 줄은 한 번 쓰고 고치지 않으며,
 * 끄는 것은 허용마다 하나의 끔 줄을 더하는 것이다. 다음 판정부터 효력이 난다. 켜고 끄는 것은 사람이 직접 한다.
 */
@Service
public class DirectGrantService implements DirectGrantPort {

  /** 켜기 · 끄기의 행위 — 역할 주기 · 회수와 같다 */
  private static final String ACTION = "P-GRANT";

  private static final String TARGET_GRANT = "직접 허용";
  private static final String TARGET_REVOKE = "직접 허용 끔";

  private final DirectGrantMapper mapper;
  private final RoleGrantMapper grants;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;

  DirectGrantService(
      DirectGrantMapper mapper,
      RoleGrantMapper grants,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger) {
    this.mapper = mapper;
    this.grants = grants;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.confirmations = confirmations;
    this.ledger = ledger;
  }

  /** 있는 계정에 켠다 — 같은 패스키 다시 확인을 소비한다. 같은 받는 계정 · 행위 · 범위의 끄지 않은 줄이 있으면 새 줄 없이 그 줄을 돌려준다. */
  @Transactional
  public DirectGranted grant(
      CurrentAccount current, DirectGrantCreate request, RequestLedgerPort.Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        request.subjectId(),
        () -> {
          scope.organization(current.organizationId());
          requireHuman(current);
          DirectGranted earlier = ledger.begin(current, requestKey, DirectGranted.class);
          if (earlier != null) {
            // 같은 요청이 다시 와도 권한은 지금 판정한다
            permissions.require(current, ACTION, request.projectId(), request.subjectId());
            return earlier;
          }
          Wanted wanted = new Wanted(request.actionId(), request.scopeKind(), request.projectId());
          AuthorizationPort.GrantBasis basis = check(current, request.subjectId(), wanted, "");
          Map<String, Object> inputs = new LinkedHashMap<>();
          inputs.put("subject_id", request.subjectId().toString());
          inputs.put("action_id", wanted.actionId());
          inputs.put("scope_kind", wanted.scopeKind());
          inputs.put(
              "scope_prj_id", wanted.projectId() == null ? null : wanted.projectId().toString());
          confirmations.consume(
              current,
              request.approvalId(),
              new ConfirmationPort.Binding(
                  ACTION, TARGET_GRANT, null, 1, wanted.projectId(), inputs),
              requestKey.value());
          DirectGranted result =
              new DirectGranted(
                  enable(current, request.subjectId(), wanted, basis, request.approvalId()));
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  /** 끈다 — 끔 줄 하나를 더한다(허용 줄은 고치지 않는다). 같은 패스키 다시 확인을 소비한다. */
  @Transactional
  public DirectGranted revoke(
      CurrentAccount current, UUID grantId, UUID approvalId, RequestLedgerPort.Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        grantId,
        () -> {
          scope.organization(current.organizationId());
          requireHuman(current);
          DirectGranted earlier = ledger.begin(current, requestKey, DirectGranted.class);
          DirectGrantRow target = mapper.one(grantId);
          // 권한 판정이 먼저다 — 역할 주기 권한이 없는 호출자에게는 그 줄이 있든 없든 같은 거부가 간다.
          // 없는 줄은 조직 범위의 권한으로 판정한다
          permissions.require(current, ACTION, target == null ? null : target.projectId(), grantId);
          if (target == null) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          if (earlier != null) {
            return earlier;
          }
          if (target.revoked()) {
            throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 끈 권한입니다");
          }
          // 끄는 사람의 역할 할당 하나가 대상의 범위를 혼자 덮어야 한다 — 역할 할당 회수와 같다
          UUID basis = grants.grantingBasis(current.accountId(), target.projectId(), ACTION);
          if (basis == null) {
            audit.denied(current, ACTION, grantId, DenyReason.OUT_OF_SCOPE);
            throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED).audited();
          }
          // 줄이는 쪽의 상한 — 남의 계정에 켜진 것은 내가 그 행위를 그 범위로 켤 수 있을 때만 끈다(덮는 할당이 근거).
          // 자기 계정에 켜진 것을 스스로 내려놓는 것은 상한 밖이다
          if (!target.subjectId().equals(current.accountId())) {
            AuthorizationPort.GrantBasis cover =
                mapper.basis(
                    current.accountId(), target.actionId(), target.scopeKind(), target.projectId());
            if (cover == null) {
              audit.denied(current, ACTION, grantId, DenyReason.OUT_OF_SCOPE);
              throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 권한은 끄지 못합니다")
                  .audited();
            }
            basis = cover.id();
          }
          confirmations.consume(
              current,
              approvalId,
              new ConfirmationPort.Binding(
                  ACTION, TARGET_REVOKE, grantId, 1, target.projectId(), Map.of()),
              requestKey.value());
          mapper.lockSubject(target.subjectId());
          if (mapper.insertRevocation(
                  grantId, current.organizationId(), current.accountId(), basis, approvalId)
              != 1) {
            throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 끈 권한입니다");
          }
          grants.bumpAuthzVersion(current.organizationId());
          audit.allowed(current, ACTION, grantId);
          DirectGranted result = new DirectGranted(grantId);
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public UUID grantOnIssue(
      CurrentAccount current, UUID accountId, Wanted wanted, String fieldPath) {
    requireHuman(current);
    AuthorizationPort.GrantBasis basis = check(current, accountId, wanted, fieldPath);
    return enable(current, accountId, wanted, basis, null);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean allGrantable(CurrentAccount current, UUID accountId) {
    for (DirectGrantRow row : mapper.effectiveOf(accountId)) {
      if (mapper.basis(current.accountId(), row.actionId(), row.scopeKind(), row.projectId())
          == null) {
        return false;
      }
    }
    return true;
  }

  /**
   * 켤 수 있는지 본다 — 범위의 꼴 · 역할 주기 권한 · 직접 켤 수 있는 행위 · 받는 계정(같은 조직의 폐기되지 않은 작업 계정, 자기 계정 아님) · 위임 상한.
   * 통과하면 근거가 되는 내 역할 할당을 돌려준다.
   */
  private AuthorizationPort.GrantBasis check(
      CurrentAccount current, UUID subjectId, Wanted wanted, String fieldPath) {
    boolean project = wanted.scopeKind().equals("프로젝트");
    UUID projectId = wanted.projectId();
    if (!(project || wanted.scopeKind().equals("조직")) || project != (projectId != null)) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, fieldPath + "/scope_kind", "권한의 범위가 맞지 않습니다");
    }
    // 권한 판정이 대상 검사보다 먼저다 — 역할 주기 권한이 없는 호출자에게는 프로젝트 · 행위 · 받는 계정이 있든 없든 같은 거부가 간다.
    // 없는 프로젝트는 조직 범위의 권한으로 판정한다(그 프로젝트의 권한만 가진 호출자는 다른 프로젝트와 똑같이 거부된다)
    boolean knownProject = projectId == null || grants.projectExists(projectId);
    permissions.require(current, ACTION, knownProject ? projectId : null, subjectId);
    if (!knownProject) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "프로젝트를 찾을 수 없습니다");
    }
    if (!Boolean.TRUE.equals(mapper.directOk(wanted.actionId()))) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, fieldPath + "/action_id", "계정에 직접 켤 수 없는 권한입니다");
    }
    // 조직 범위의 행위(프로젝트 만들기)를 프로젝트 하나에 켜는 것처럼, 그 행위가 뜻을 갖지 않는 범위로는 켜지 않는다
    if (!mapper.scopeAllowed(wanted.actionId(), wanted.scopeKind())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, fieldPath + "/scope_kind", "이 권한을 켤 수 없는 범위입니다");
    }
    String subjectKind = grants.accountKind(subjectId);
    if (subjectKind == null || !subjectKind.equals("작업")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "권한을 직접 켤 수 없는 계정입니다");
    }
    if (subjectId.equals(current.accountId())) {
      audit.denied(current, ACTION, subjectId, DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "자기 계정에는 권한을 켜지 못합니다").audited();
    }
    AuthorizationPort.GrantBasis basis =
        mapper.basis(current.accountId(), wanted.actionId(), wanted.scopeKind(), projectId);
    if (basis == null) {
      audit.denied(current, ACTION, subjectId, DenyReason.OUT_OF_SCOPE);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 권한입니다").audited();
    }
    return basis;
  }

  /** 받는 계정 줄을 잡은 뒤 끄지 않은 줄을 다시 본다 — 있으면 그 줄, 없으면 새 줄 하나 */
  private UUID enable(
      CurrentAccount current,
      UUID subjectId,
      Wanted wanted,
      AuthorizationPort.GrantBasis basis,
      @Nullable UUID approvalId) {
    mapper.lockSubject(subjectId);
    UUID existing =
        mapper.active(subjectId, wanted.actionId(), wanted.scopeKind(), wanted.projectId());
    if (existing != null) {
      audit.allowed(current, ACTION, existing);
      return existing;
    }
    UUID id = Ids.next();
    mapper.insert(
        id,
        current.organizationId(),
        subjectId,
        wanted.actionId(),
        wanted.scopeKind(),
        wanted.projectId(),
        current.accountId(),
        basis.id(),
        basis.version(),
        approvalId);
    grants.bumpAuthzVersion(current.organizationId());
    audit.allowed(current, ACTION, id);
    return id;
  }

  /** 권한을 켜고 끄는 것은 사람이 로그인 세션에서 한다 — 프로젝트 연결(에이전트) 주체는 하지 못한다 */
  private static void requireHuman(CurrentAccount current) {
    if (!current.human()) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "권한을 켜고 끄는 것은 사람이 직접 합니다");
    }
  }
}
