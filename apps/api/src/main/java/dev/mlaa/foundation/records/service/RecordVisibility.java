package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 기록 엔진의 읽기 판정 — 볼 수 없으면 거부 감사 한 줄을 남기고 없는 것으로(404) 답한다. 읽기 입구와 쓰기 입구가 같이 쓴다 */
@Component
final class RecordVisibility {

  private final RecordMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;

  RecordVisibility(RecordMapper mapper, AuthorizationPort permissions, AuditLog audit) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
  }

  /** 기록이 든 프로젝트의 내용을 볼 수 없으면 없는 것으로 답한다 */
  RecordRow visible(CurrentAccount current, UUID recordId, @Nullable Integer version) {
    RecordRow row = mapper.record(recordId, version);
    if (row == null || !permissions.allowed(current, "P-VIEW-CONTENT", row.projectId())) {
      audit.denied(current, "P-VIEW-CONTENT", recordId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    return row;
  }

  /** 프로젝트가 이 조직에 없거나 내용을 볼 수 없으면 없는 것으로 답한다 */
  void requireVisible(CurrentAccount current, UUID projectId) {
    if (!mapper.projectExists(projectId)
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      audit.denied(current, "P-VIEW-CONTENT", projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
  }
}
