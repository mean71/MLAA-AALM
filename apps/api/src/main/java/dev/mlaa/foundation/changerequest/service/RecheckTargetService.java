package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.changerequest.domain.RecheckTargetRow;
import dev.mlaa.foundation.changerequest.domain.StaleReference;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Item;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Page;
import dev.mlaa.foundation.changerequest.mapper.RecheckTargetMapper;
import dev.mlaa.foundation.records.spi.VersionFollowers;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 재확인 대상 — 기록이 새 버전이 되면 그 기록의 옛 버전을 가리키던 기록마다 「다시 볼 것」이 생긴다.
 *
 * <p>새 버전과 같은 트랜잭션에서 만든다. 같은 원인 기록 · 영향 기록 · 링크 종류 · 줄의 재확인 대상이 열려 있으면 새로 만들지 않는다. 시스템은 재확인 대상을 스스로
 * 닫지 않는다.
 */
@Service
public class RecheckTargetService implements VersionFollowers {

  /** 계약의 해결 유형 */
  private static final Set<String> CLOSES = Set.of("갱신함", "영향 없음", "보류", "취소");

  /** 목록에서 정렬할 수 있는 열 */
  private static final Set<String> SORTABLE =
      Set.of("kind", "cause_ver", "target_ver", "via_kind", "close", "recheck_target_at");

  private final RecheckTargetMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;

  RecheckTargetService(
      RecheckTargetMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void created(UUID organizationId, UUID recordId, int version) {
    for (StaleReference reference : mapper.staleReferences(recordId, version)) {
      mapper.insert(
          Ids.next(),
          organizationId,
          recordId,
          version,
          reference.fromId(),
          reference.fromVersion(),
          reference.kind(),
          reference.fromItem(),
          reference.toItem());
    }
  }

  /**
   * 목록 조건.
   *
   * @param causeId 원인 기록
   * @param targetId 영향받는 기록
   * @param close 해결 유형(고르지 않으면 열린 것만)
   * @param search 찾기 글자
   * @param filter 열 규칙(받지 않음)
   * @param sort 정렬
   * @param group 묶기(받지 않음)
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record ListQuery(
      @Nullable UUID causeId,
      @Nullable UUID targetId,
      @Nullable String close,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {}

  @Transactional(readOnly = true)
  public Page list(CurrentAccount current, UUID projectId, ListQuery query) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-CONTENT", projectId, () -> listWork(current, projectId, query));
  }

  private Page listWork(CurrentAccount current, UUID projectId, ListQuery query) {
    scope.organization(current.organizationId());
    if (!mapper.projectExists(projectId)
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String given = query.close();
    String close = given == null || given.isBlank() ? null : given.strip();
    if (close != null && !CLOSES.contains(close)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/close", "해결 유형은 갱신함 · 영향 없음 · 보류 · 취소 가운데 하나입니다");
    }
    ListConditions conditions =
        ListConditions.of(
            query.search(),
            query.filter(),
            query.sort(),
            query.group(),
            query.page(),
            query.size(),
            SORTABLE);
    List<Item> items =
        mapper.list(projectId, query.causeId(), query.targetId(), close, conditions).stream()
            .map(RecheckTargetService::item)
            .toList();
    return new Page(
        items,
        mapper.count(projectId, query.causeId(), query.targetId(), close, conditions),
        conditions.page(),
        conditions.size());
  }

  private static Item item(RecheckTargetRow row) {
    return new Item(
        row.causeKind(),
        row.causeId(),
        row.causeVersion(),
        row.targetId(),
        row.targetVersion(),
        row.viaKind(),
        row.close(),
        row.reason(),
        row.closedBy(),
        row.closedAt());
  }
}
