package dev.mlaa.foundation.audit.service;

import dev.mlaa.foundation.audit.domain.AuditRow;
import dev.mlaa.foundation.audit.domain.GrantRoleName;
import dev.mlaa.foundation.audit.dto.AuditDtos.Item;
import dev.mlaa.foundation.audit.dto.AuditDtos.Page;
import dev.mlaa.foundation.audit.mapper.AuditLogMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 감사 보기 — 누가 · 무엇을 · 언제 했고 허용됐는지를 새것부터 읽는다.
 *
 * <p>감사 조회 권한을 확인한 뒤 프로젝트의 내용 보기 범위로 좁힌다. 기록 하나의 감사는 그 기록이 든 프로젝트의 내용을 볼 수 있는 사람만 본다. 프로젝트 범위로만 감사
 * 보기를 받은 사람은 그 프로젝트(와 그 안의 대상)로 좁힌 조회만 하고, 조직 전체 감사는 조직 범위 권한자만 본다.
 */
@Service
public class AuditQueryService {

  /** 판정 결과 — 감사 표 제약의 허용 값 */
  private static final java.util.Set<String> DECISIONS = java.util.Set.of("허용", "거부", "버전 불일치");

  private static final Set<String> AUDIT_SORT =
      Set.of("at", "action_id", "target_kind", "origin", "decision");

  private final AuditLogMapper mapper;
  private final AuthorizationPort permissions;
  private final DbScope scope;

  AuditQueryService(AuditLogMapper mapper, AuthorizationPort permissions, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public Page list(
      CurrentAccount current,
      @Nullable String targetKind,
      @Nullable UUID targetId,
      @Nullable String decision,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    return list(
        current, targetKind, targetId, decision, null, search, filter, sort, group, page, size);
  }

  /**
   * 관련 계정으로 좁히면 그 계정이 한 일과 그 계정에 한 일(할당 · 이어졌던 구성원 · 연결 · 코드 · 패스키 · 세션)만 남긴다 — 조직 범위 감사 보기가 있어야
   * 하고, 보이는 범위 규칙은 그대로다.
   */
  @Transactional(readOnly = true)
  public Page list(
      CurrentAccount current,
      @Nullable String targetKind,
      @Nullable UUID targetId,
      @Nullable String decision,
      @Nullable UUID relatedAccountId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    return list(
        current,
        targetKind,
        targetId,
        decision,
        relatedAccountId,
        null,
        search,
        filter,
        sort,
        group,
        page,
        size);
  }

  /**
   * 프로젝트로 좁히면(inProject) 그 프로젝트와 그 안 대상(기록 · 변경 요청 · 역할 할당 · 추적 링크)의 사건만 남긴다 — 대상 하나로 좁힌 조회와 같은
   * 판정(그 프로젝트 범위의 감사 보기 + 내용 보기)이고, 보이는 범위 규칙은 그대로다. 대상과 함께 주지 않는다.
   */
  @Transactional(readOnly = true)
  public Page list(
      CurrentAccount current,
      @Nullable String targetKind,
      @Nullable UUID targetId,
      @Nullable String decision,
      @Nullable UUID relatedAccountId,
      @Nullable UUID inProject,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    scope.organization(current.organizationId());
    if (inProject != null && targetId != null) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/project_id", "프로젝트와 대상 가운데 하나로만 좁힙니다");
    }
    // 프로젝트(또는 그 안의 대상)로 좁힌 조회는 그 프로젝트 범위의 감사 보기로, 그 밖은 조직 범위로 판정한다.
    UUID projectId = null;
    if (targetId != null) {
      projectId = mapper.recordProject(targetId);
    } else if (inProject != null) {
      projectId = mapper.recordProject(inProject);
      // 조직 안의 프로젝트가 아니면 없는 것으로 답한다(조직 범위 감사로 넘기지 않는다)
      if (!inProject.equals(projectId)) {
        throw new MlaaException(ErrorCode.NOT_VISIBLE);
      }
    }
    permissions.require(current, "P-VIEW-META", projectId);
    if (decision != null && !DECISIONS.contains(decision)) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/decision", "허용 · 거부 · 버전 불일치 가운데 하나");
    }
    if (projectId != null) {
      if (!permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
        throw new MlaaException(ErrorCode.NOT_VISIBLE);
      }
    }
    List<UUID> projects =
        mapper.projects().stream()
            .filter(id -> permissions.allowed(current, "P-VIEW-CONTENT", id))
            .toList();
    ListConditions conditions =
        ListConditions.of(search, filter, sort, group, page, size, AUDIT_SORT);
    List<AuditRow> rows =
        mapper.list(
            targetKind, targetId, decision, relatedAccountId, inProject, projects, conditions);
    BiFunction<UUID, Integer, @Nullable String> roleName = roleNames(rows);
    List<Item> items =
        rows.stream()
            .map(row ->
                new Item(
                    row.accountId(),
                    row.connectionId(),
                    row.origin(),
                    row.actionId(),
                    row.targetKind(),
                    row.targetId(),
                    row.fromVersion(),
                    row.toVersion(),
                    AuditBasisText.of(row.basis(), roleName),
                    row.at(),
                    row.decision()))
            .toList();
    return new Page(
        items,
        mapper.count(
            targetKind, targetId, decision, relatedAccountId, inProject, projects, conditions),
        conditions.page(),
        conditions.size());
  }

  /** 근거에 든 할당의 역할 이름 — 한 쪽 분량을 한 번에 읽는다 */
  private BiFunction<UUID, Integer, @Nullable String> roleNames(List<AuditRow> rows) {
    Set<UUID> ids =
        rows.stream()
            .flatMap(row -> AuditBasisText.grant(row.basis()).stream())
            .map(AuditBasisText.GrantRef::id)
            .collect(Collectors.toSet());
    List<GrantRoleName> names = ids.isEmpty() ? List.of() : mapper.grantRoleNames(ids);
    return (id, version) ->
        names.stream()
            .filter(name -> name.grantId().equals(id) && name.version() == version)
            .map(GrantRoleName::name)
            .findFirst()
            .orElse(null);
  }
}
