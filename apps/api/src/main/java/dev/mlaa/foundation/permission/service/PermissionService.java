package dev.mlaa.foundation.permission.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.permission.mapper.PermissionMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PermissionPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 권한 판정 — 계정의 끊지 않은 역할 할당이 그 행위를 허용하는지 요청 때마다 표에서 읽는다(따로 저장하지 않는다).
 *
 * <p>조직 범위의 할당은 그 조직의 모든 프로젝트에 통하고, 프로젝트 범위의 할당은 그 프로젝트에만 통한다.
 */
@Service
class PermissionService implements PermissionPort {

  private final PermissionMapper mapper;
  private final AuditLog audit;

  PermissionService(PermissionMapper mapper, AuditLog audit) {
    this.mapper = mapper;
    this.audit = audit;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void require(CurrentAccount current, String actionId, @Nullable UUID projectId) {
    if (!mapper.allowed(current.accountId(), actionId, projectId)) {
      audit.denied(current.organizationId(), current.accountId(), actionId, "행위_권한_없음");
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean allowed(CurrentAccount current, String actionId, @Nullable UUID projectId) {
    return mapper.allowed(current.accountId(), actionId, projectId);
  }
}
