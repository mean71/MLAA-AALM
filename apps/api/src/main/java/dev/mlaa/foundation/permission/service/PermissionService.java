package dev.mlaa.foundation.permission.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.permission.mapper.PermissionMapper;
import dev.mlaa.foundation.permission.mapper.RoleGrantMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 권한 판정 — 계정의 끊지 않은 역할 할당이 그 행위를 허용하는지, 또는 그 행위를 계정에 직접 켰는지를 요청 때마다 한 곳(계정의 유효 행위)에서 읽는다(따로 저장하지
 * 않는다). 남에게 주는 근거는 역할 할당만이다 — 직접 켠 행위는 「할 수 있음」만 준다.
 *
 * <p>조직 범위의 할당은 그 조직의 모든 프로젝트에 통하고, 프로젝트 범위의 할당은 그 프로젝트에만 통한다. 프로젝트를 말한 판정은 그 프로젝트가 이 조직에 있을 때만
 * 허용한다 — 조직 범위의 권한이 있어도 남의 조직의 프로젝트 ID로는 아무것도 열리지 않는다.
 */
@Service
class PermissionService implements AuthorizationPort {

  private final PermissionMapper mapper;
  private final AuditLog audit;
  private final RoleGrantMapper grants;

  PermissionService(PermissionMapper mapper, AuditLog audit, RoleGrantMapper grants) {
    this.mapper = mapper;
    this.audit = audit;
    this.grants = grants;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void require(CurrentAccount current, String actionId, @Nullable UUID projectId) {
    require(current, actionId, projectId, null);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void require(
      CurrentAccount current, String actionId, @Nullable UUID projectId, @Nullable UUID targetId) {
    if (!mapper.allowed(current.accountId(), actionId, projectId)) {
      audit.denied(current, actionId, targetId, DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED).audited();
    }
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Judgement judge(CurrentAccount current, String actionId, @Nullable UUID projectId) {
    GrantBasis grant = mapper.grant(current.accountId(), actionId, projectId);
    return new Judgement(grant != null, grant, mapper.authVersion(current.organizationId()));
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean allowed(CurrentAccount current, String actionId, @Nullable UUID projectId) {
    return mapper.allowed(current.accountId(), actionId, projectId);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean allowedFor(UUID accountId, String actionId, UUID projectId) {
    return mapper.allowed(accountId, actionId, projectId);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean agentCallable(String actionId) {
    return mapper.agentCallable(actionId);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void requireForAccount(
      CurrentAccount current,
      UUID accountId,
      String actionId,
      UUID projectId,
      String attemptedAction) {
    if (!mapper.allowed(accountId, actionId, projectId)) {
      audit.denied(current, attemptedAction, null, DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "제안자의 지금 쓰기 권한을 확인해 주세요").audited();
    }
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public @Nullable GrantBasis delegationBasis(
      CurrentAccount current, UUID roleId, String scopeKind, @Nullable UUID projectId) {
    return grants.delegationBasis(current.accountId(), roleId, scopeKind, projectId);
  }
}
