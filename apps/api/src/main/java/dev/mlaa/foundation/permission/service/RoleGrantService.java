package dev.mlaa.foundation.permission.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.permission.domain.GrantTarget;
import dev.mlaa.foundation.permission.domain.RoleRow;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.Changed;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantCreate;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantItem;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantPage;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.RoleAction;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.RoleItem;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.RolePage;
import dev.mlaa.foundation.permission.mapper.RoleDefinitionMapper;
import dev.mlaa.foundation.permission.mapper.RoleGrantMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.RoleScope;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 역할 할당 — 주기와 회수.
 *
 * <p>할당은 한 번 쓰고 고치지 않는다. 회수는 할당마다 하나의 회수 줄을 더하는 것이고, 다음 판정부터 효력이 난다. 주는 사람은 자기 위임 상한 안의 역할만 준다. 주인
 * 역할은 주지도 회수하지도 못한다(가입과 소유권 이전에서만 옮겨진다). 권한이 바뀌면 조직 권한 버전을 올린다 — 화면이 내 유효 권한을 다시 읽는다.
 */
@Service
public class RoleGrantService {

  private final RoleGrantMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;
  private final RoleDefinitionMapper definitions;

  RoleGrantService(
      RoleGrantMapper mapper,
      RoleDefinitionMapper definitions,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger) {
    this.mapper = mapper;
    this.definitions = definitions;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.confirmations = confirmations;
    this.ledger = ledger;
  }

  /** 역할 목록 — 받은 수 · 보관 · 지금 버전을 만든 때와 사람 · 지금 계정이 고칠 수 있나를 함께 */
  @Transactional(readOnly = true)
  public RolePage roles(CurrentAccount current, boolean includeArchived) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    boolean canWrite = permissions.allowed(current, "P-ROLE-WRITE", null);
    boolean canWriteApprover = canWrite && permissions.allowed(current, "P-APPROVER-GRANT", null);
    List<RoleItem> items =
        definitions.roles(includeArchived).stream()
            .map(role ->
                new RoleItem(
                    role.id(),
                    role.name(),
                    role.version(),
                    role.roleClass(),
                    role.organizationId() == null,
                    role.scope(),
                    role.archivedAt() == null && grantable(current, role.id(), role.scope()),
                    mapper.roleActions(role.id(), role.version()).stream()
                        .map(action -> new RoleAction(action.actionId(), action.scope()))
                        .toList(),
                    mapper.grantableActions(role.id(), role.version()),
                    "조직".equals(role.scope()) || "프로젝트".equals(role.scope()) ? role.scope() : null,
                    role.grantCount(),
                    role.accountCount(),
                    role.archivedAt(),
                    role.versionAt(),
                    role.versionByName(),
                    role.organizationId() != null
                        && role.archivedAt() == null
                        && (role.roleClass().equals("일반")
                            ? canWrite
                            : role.roleClass().equals("승인 전용") && canWriteApprover)))
            .toList();
    return new RolePage(items, items.size(), 1, Math.max(items.size(), 1));
  }

  private boolean grantable(CurrentAccount current, UUID roleId, @Nullable String roleScope) {
    return roleScope != null
        && permissions.delegationBasis(current, roleId, roleScope, null) != null;
  }

  @Transactional
  public Changed grant(
      CurrentAccount current, GrantCreate request, RequestLedgerPort.Key requestKey) {
    scope.organization(current.organizationId());
    RoleRow role = mapper.role(request.roleId());
    String action =
        role != null && role.roleClass().equals("승인 전용") ? "P-APPROVER-GRANT" : "P-GRANT";
    return AuditLog.attempt(
        audit,
        current,
        action,
        request.subjectId(),
        () -> {
          Changed earlier = ledger.begin(current, requestKey, Changed.class);
          if (earlier != null) {
            // 같은 요청이 다시 와도 권한은 지금 판정한다
            permissions.require(current, action, request.projectId(), request.subjectId());
            return earlier;
          }
          Changed result = grant(current, request, requestKey.value(), null);
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  private Changed grant(
      CurrentAccount current,
      GrantCreate request,
      String requestKey,
      @org.jspecify.annotations.Nullable UUID replaces) {
    scope.organization(current.organizationId());
    boolean project = request.scopeKind().equals("프로젝트");
    UUID projectId = request.projectId();
    if (!(project || request.scopeKind().equals("조직")) || project != (projectId != null)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "역할의 범위가 맞지 않습니다");
    }
    if (projectId != null && !mapper.projectExists(projectId)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "프로젝트를 찾을 수 없습니다");
    }
    // 권한 판정이 대상 검사보다 먼저다 — 줄 권한이 없는 계정에는 대상 계정 · 역할의 사정을 알리지 않는다
    RoleRow role = mapper.role(request.roleId());
    String action =
        role != null && role.roleClass().equals("승인 전용") ? "P-APPROVER-GRANT" : "P-GRANT";
    permissions.require(current, action, projectId, request.subjectId());
    String subjectKind = mapper.accountKind(request.subjectId());
    if (subjectKind == null || !subjectKind.equals("작업")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "역할을 받을 수 없는 계정입니다");
    }
    if (role == null || role.roleClass().equals("주인") || role.roleClass().equals("서비스")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "줄 수 없는 역할입니다");
    }
    RoleScope.require(role.scope(), request.scopeKind(), "/scope_kind");
    if (role.version() != request.roleVersion()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "역할이 바뀌었습니다 — 다시 읽어 주세요");
    }
    if (request.subjectId().equals(current.accountId())) {
      audit.denied(current, action, request.subjectId(), DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "자기 계정에는 역할을 부여하지 못합니다").audited();
    }
    AuthorizationPort.GrantBasis basis =
        permissions.delegationBasis(current, role.id(), request.scopeKind(), projectId);
    if (basis == null) {
      audit.denied(current, action, request.subjectId(), DenyReason.OUT_OF_SCOPE);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 역할입니다").audited();
    }
    Map<String, Object> inputs = new LinkedHashMap<>();
    inputs.put("subject_id", request.subjectId().toString());
    inputs.put("role_id", request.roleId().toString());
    inputs.put("role_ver", request.roleVersion());
    inputs.put("scope_kind", request.scopeKind());
    inputs.put("scope_prj_id", projectId == null ? null : projectId.toString());
    confirmations.consume(
        current,
        request.approvalId(),
        new ConfirmationPort.Binding(action, "역할 할당", replaces, 1, projectId, inputs),
        requestKey);
    UUID id = Ids.next();
    mapper.insert(
        id,
        current.organizationId(),
        request.subjectId(),
        role.id(),
        role.version(),
        role.roleClass(),
        request.scopeKind(),
        projectId,
        current.accountId(),
        basis.id(),
        basis.version(),
        request.approvalId(),
        replaces);
    mapper.bumpAuthzVersion(current.organizationId());
    audit.allowed(current, action, id);
    return new Changed(id, 1);
  }

  @Transactional
  public Changed revoke(
      CurrentAccount current, UUID grantId, UUID approvalId, RequestLedgerPort.Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        grantAction(current, grantId),
        grantId,
        () -> {
          scope.organization(current.organizationId());
          Changed earlier = ledger.begin(current, requestKey, Changed.class);
          if (earlier != null) {
            rejudge(current, grantId);
            return earlier;
          }
          Changed result = revokeWork(current, grantId, approvalId, requestKey.value());
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  /** 그 할당을 다루는 행위 — 승인 전용 역할의 할당이면 승인 전용 역할 주기, 그 밖은 권한 주기(실패 감사도 같은 이름으로 남긴다) */
  private String grantAction(CurrentAccount current, UUID grantId) {
    scope.organization(current.organizationId());
    GrantTarget target = mapper.grant(grantId);
    return target != null && target.roleClass().equals("승인 전용") ? "P-APPROVER-GRANT" : "P-GRANT";
  }

  /** 같은 요청이 다시 왔을 때 — 그 할당을 다루는 권한을 지금 다시 판정한다 */
  private void rejudge(CurrentAccount current, UUID grantId) {
    GrantTarget target = mapper.grant(grantId);
    requireFor(current, target, grantId);
  }

  /**
   * 그 할당을 다루는 권한을 판정하고 행위를 돌려준다 — 권한 판정이 「없는 할당」 응답보다 먼저다. 역할 주기 권한이 없는 호출자에게는 그 할당이 있든 없든 같은 거부가
   * 간다(없는 할당은 조직 범위의 역할 주기 권한으로 판정한다). 권한이 있는데 할당이 없으면 없는 것으로 답한다.
   */
  private String requireFor(CurrentAccount current, @Nullable GrantTarget target, UUID grantId) {
    String action =
        target != null && target.roleClass().equals("승인 전용") ? "P-APPROVER-GRANT" : "P-GRANT";
    permissions.require(current, action, target == null ? null : target.projectId(), grantId);
    if (target == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return action;
  }

  private Changed revokeWork(
      CurrentAccount current, UUID grantId, UUID approvalId, String requestKey) {
    scope.organization(current.organizationId());
    GrantTarget found = mapper.grant(grantId);
    String action = requireFor(current, found, grantId);
    GrantTarget target = java.util.Objects.requireNonNull(found);
    if (target.roleClass().equals("주인")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "주인 역할은 회수하지 못합니다");
    }
    if (target.revoked()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 회수된 할당입니다");
    }
    // 회수하는 사람의 할당 하나가 대상의 범위를 혼자 덮어야 한다
    UUID basis = mapper.grantingBasis(current.accountId(), target.projectId(), action);
    if (basis == null) {
      audit.denied(current, action, grantId, DenyReason.OUT_OF_SCOPE);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED).audited();
    }
    basis = withinCeiling(current, target, action, grantId, basis);
    confirmations.consume(
        current,
        approvalId,
        new ConfirmationPort.Binding(action, "역할 할당 회수", grantId, 1, target.projectId(), Map.of()),
        requestKey);
    if (mapper.insertRevocation(
            grantId, current.organizationId(), current.accountId(), basis, approvalId)
        != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 회수된 할당입니다");
    }
    mapper.bumpAuthzVersion(current.organizationId());
    audit.allowed(current, action, grantId);
    return new Changed(grantId, 1);
  }

  /**
   * 줄이는 쪽의 상한 — 남의 계정의 할당은 그 역할이 가진 행위(할 수 있음 · 남에게 줄 수 있음)를 그 범위에서 내가 전부 줄 수 있을 때만 거둔다. 주는 쪽과 같은
   * 꼴이다: 내 역할 할당 하나가 혼자 덮어야 하고, 덮는 그 할당이 회수의 근거로 남는다. 자기 계정의 할당을 스스로 내려놓는 것과 보관한 역할의 할당(아무 권한도 주지
   * 않는다)은 상한 밖이다 — 역할 주기 권한과 범위만 본다.
   */
  private UUID withinCeiling(
      CurrentAccount current, GrantTarget target, String action, UUID grantId, UUID granting) {
    if (target.subjectId().equals(current.accountId()) || mapper.role(target.roleId()) == null) {
      return granting;
    }
    AuthorizationPort.GrantBasis cover =
        permissions.delegationBasis(
            current, target.roleId(), target.scopeKind(), target.projectId());
    if (cover == null) {
      audit.denied(current, action, grantId, DenyReason.OUT_OF_SCOPE);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 권한은 거두지 못합니다")
          .audited();
    }
    return cover.id();
  }

  @Transactional
  public Changed replace(
      CurrentAccount current,
      UUID grantId,
      dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantReplace request,
      RequestLedgerPort.Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        grantAction(current, grantId),
        grantId,
        () -> {
          scope.organization(current.organizationId());
          Changed earlier = ledger.begin(current, requestKey, Changed.class);
          if (earlier != null) {
            rejudge(current, grantId);
            return earlier;
          }
          Changed result = replaceWork(current, grantId, request, requestKey.value());
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  private Changed replaceWork(
      CurrentAccount current,
      UUID grantId,
      dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantReplace request,
      String requestKey) {
    scope.organization(current.organizationId());
    GrantTarget found = mapper.grant(grantId);
    String action = requireFor(current, found, grantId);
    GrantTarget target = java.util.Objects.requireNonNull(found);
    UUID granting = mapper.grantingBasis(current.accountId(), target.projectId(), action);
    if (target.roleClass().equals("주인") || target.revoked() || granting == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "바꿀 수 없는 할당입니다");
    }
    // 바꾸기 = 옛 할당의 회수 + 새 할당 — 옛 할당에는 회수의 상한을, 새 할당에는 주는 쪽 상한을 건다
    UUID basis = withinCeiling(current, target, action, grantId, granting);
    Changed result =
        grant(
            current,
            new GrantCreate(
                target.subjectId(),
                request.roleId(),
                request.roleVersion(),
                request.scopeKind(),
                request.projectId(),
                request.approvalId()),
            requestKey,
            grantId);
    if (mapper.insertRevocation(
            grantId, current.organizationId(), current.accountId(), basis, request.approvalId())
        != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 회수된 할당입니다");
    }
    return result;
  }

  @Transactional(readOnly = true)
  public GrantPage grants(CurrentAccount current) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-GRANT", null);
    List<GrantItem> items =
        mapper.grants().stream()
            .map(g ->
                new GrantItem(
                    g.id(),
                    g.subjectId(),
                    g.roleId(),
                    g.roleVersion(),
                    g.scopeKind(),
                    g.projectId(),
                    g.byId(),
                    g.basisKind(),
                    g.revoked() ? "회수됨" : "유효"))
            .toList();
    return new GrantPage(items, items.size(), 1, Math.max(items.size(), 1));
  }
}
