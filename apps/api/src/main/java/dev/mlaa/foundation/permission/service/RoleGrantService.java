package dev.mlaa.foundation.permission.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.permission.domain.GrantTarget;
import dev.mlaa.foundation.permission.domain.RoleRow;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.Changed;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantCreate;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantItem;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantPage;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.RoleAction;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.RoleItem;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.RolePage;
import dev.mlaa.foundation.permission.mapper.RoleGrantMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.UUID;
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

  RoleGrantService(
      RoleGrantMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public RolePage roles(CurrentAccount current) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    List<RoleItem> items =
        mapper.roles().stream()
            .map(role ->
                new RoleItem(
                    role.id(),
                    role.name(),
                    role.version(),
                    role.roleClass(),
                    role.productRole(),
                    role.scope(),
                    grantable(current, role),
                    mapper.roleActions(role.id(), role.version()).stream()
                        .map(action -> new RoleAction(action.actionId(), action.scope()))
                        .toList(),
                    mapper.grantableActions(role.id(), role.version())))
            .toList();
    return new RolePage(items, items.size(), 1, Math.max(items.size(), 1));
  }

  private boolean grantable(CurrentAccount current, RoleRow role) {
    String roleScope = role.scope();
    return roleScope != null
        && permissions.delegationBasis(current, role.id(), roleScope, null) != null;
  }

  @Transactional
  public Changed grant(CurrentAccount current, GrantCreate request) {
    scope.organization(current.organizationId());
    boolean project = request.scopeKind().equals("프로젝트");
    UUID projectId = request.projectId();
    if (!(project || request.scopeKind().equals("조직")) || project != (projectId != null)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "역할의 범위가 맞지 않습니다");
    }
    if (projectId != null && !mapper.projectExists(projectId)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "프로젝트를 찾을 수 없습니다");
    }
    String subjectKind = mapper.accountKind(request.subjectId());
    if (subjectKind == null || !subjectKind.equals("작업")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "역할을 받을 수 없는 계정입니다");
    }
    RoleRow role = mapper.role(request.roleId());
    if (role == null || role.roleClass().equals("주인") || role.roleClass().equals("서비스")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "줄 수 없는 역할입니다");
    }
    if (role.version() != request.roleVersion()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "역할이 바뀌었습니다 — 다시 읽어 주세요");
    }
    String action = role.roleClass().equals("승인 전용") ? "P-APPROVER-GRANT" : "P-GRANT";
    permissions.require(current, action, projectId);
    if (request.subjectId().equals(current.accountId())) {
      audit.denied(current.organizationId(), current.accountId(), action, "행위_권한_없음");
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "자기 계정에는 역할을 부여하지 못합니다");
    }
    AuthorizationPort.GrantBasis basis =
        permissions.delegationBasis(current, role.id(), request.scopeKind(), projectId);
    if (basis == null) {
      audit.denied(current.organizationId(), current.accountId(), action, "범위_밖");
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 역할입니다");
    }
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
        basis.version());
    mapper.bumpAuthzVersion(current.organizationId());
    audit.allowed(current.organizationId(), current.accountId(), action, id);
    return new Changed(id, 1);
  }

  @Transactional
  public Changed revoke(CurrentAccount current, UUID grantId) {
    scope.organization(current.organizationId());
    GrantTarget target = mapper.grant(grantId);
    if (target == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String action = target.roleClass().equals("승인 전용") ? "P-APPROVER-GRANT" : "P-GRANT";
    permissions.require(current, action, target.projectId());
    if (target.roleClass().equals("주인")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "주인 역할은 회수하지 못합니다");
    }
    if (target.revoked()) {
      // 회수는 할당마다 하나 — 이미 회수된 것은 그대로 끝난 것으로 답한다
      return new Changed(grantId, 1);
    }
    // 회수하는 사람의 할당 하나가 대상의 범위를 혼자 덮어야 한다
    UUID basis = mapper.grantingBasis(current.accountId(), target.projectId(), action);
    if (basis == null) {
      audit.denied(current.organizationId(), current.accountId(), action, "범위_밖");
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
    mapper.insertRevocation(grantId, current.organizationId(), current.accountId(), basis);
    mapper.bumpAuthzVersion(current.organizationId());
    audit.allowed(current.organizationId(), current.accountId(), action, grantId);
    return new Changed(grantId, 1);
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
