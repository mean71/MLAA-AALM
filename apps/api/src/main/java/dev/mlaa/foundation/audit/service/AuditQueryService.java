package dev.mlaa.foundation.audit.service;

import dev.mlaa.foundation.audit.dto.AuditDtos.Item;
import dev.mlaa.foundation.audit.dto.AuditDtos.Page;
import dev.mlaa.foundation.audit.mapper.AuditLogMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PermissionPort;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 감사 보기 — 누가 · 무엇을 · 언제 했고 허용됐는지를 새것부터 읽는다.
 *
 * <p>감사 조회 권한을 확인한 뒤 프로젝트의 내용 보기 범위로 좁힌다. 기록 하나의 감사는 그 기록이 든 프로젝트의 내용을 볼 수 있는 사람만 본다.
 */
@Service
public class AuditQueryService {

  private static final int MAX_PAGE_SIZE = 100;

  private final AuditLogMapper mapper;
  private final PermissionPort permissions;
  private final DbScope scope;

  AuditQueryService(AuditLogMapper mapper, PermissionPort permissions, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public Page list(
      CurrentAccount current,
      @Nullable String targetKind,
      @Nullable UUID targetId,
      int page,
      int size) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    UUID projectId = targetId == null ? null : mapper.recordProject(targetId);
    if (projectId != null) {
      if (!permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
        throw new MlaaException(ErrorCode.NOT_VISIBLE);
      }
    }
    List<UUID> projects =
        mapper.projects().stream()
            .filter(id -> permissions.allowed(current, "P-VIEW-CONTENT", id))
            .toList();
    int limit = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
    int number = Math.max(1, page);
    List<Item> items =
        mapper.list(targetKind, targetId, projects, limit, (long) (number - 1) * limit).stream()
            .map(row ->
                new Item(
                    row.id(),
                    row.accountId(),
                    row.connectionId(),
                    row.actorName(),
                    row.origin(),
                    row.actionId(),
                    row.targetKind(),
                    row.targetId(),
                    row.fromVersion(),
                    row.toVersion(),
                    row.basis(),
                    row.at(),
                    row.decision(),
                    row.reason()))
            .toList();
    return new Page(items, mapper.count(targetKind, targetId, projects), number, limit);
  }
}
