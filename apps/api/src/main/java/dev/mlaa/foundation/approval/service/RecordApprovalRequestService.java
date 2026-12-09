package dev.mlaa.foundation.approval.service;

import dev.mlaa.foundation.approval.domain.ApprovalRequestRow;
import dev.mlaa.foundation.approval.domain.ApprovalTarget;
import dev.mlaa.foundation.approval.dto.RecordApprovalRequestDtos.Item;
import dev.mlaa.foundation.approval.dto.RecordApprovalRequestDtos.Page;
import dev.mlaa.foundation.approval.dto.RecordApprovalRequestDtos.RecordPage;
import dev.mlaa.foundation.approval.mapper.ApprovalMapper;
import dev.mlaa.foundation.approval.mapper.RecordApprovalRequestMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 결재 요청 — 기록 한 버전의 승인을 요청해 두면 그 프로젝트에서 기록을 승인할 수 있는 사람 모두의 결재할 일에 보인다.
 *
 * <p>요청은 추가만 하고 닫지 않는다 — 상태는 계산한다: 그 버전이 승인되면(요청에서 연 승인 · 바로 한 승인 · 변경 요청 반영 어느 길이든) 같은 대상 · 버전의
 * 요청은 모두 닫힘, 승인 안 된 채 대상이 새 버전이 되면 낡음. 올리기는 대상 기록 종류의 쓰기 행위로 판정하고 공통 쓰기 틀을 지난다(사람 · 에이전트 같은 길). 같은
 * 사람이 같은 대상 · 버전에 두 번 올리지 못한다(같은 요청 ID로 다시 오면 처음 결과).
 */
@Service
public class RecordApprovalRequestService {

  private static final Set<Integer> SIZES = Set.of(25, 50, 100);

  private final RecordApprovalRequestMapper mapper;
  private final ApprovalMapper approvals;
  private final RecordAccess records;
  private final WriteTemplate writes;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;

  RecordApprovalRequestService(
      RecordApprovalRequestMapper mapper,
      ApprovalMapper approvals,
      RecordAccess records,
      WriteTemplate writes,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope) {
    this.mapper = mapper;
    this.approvals = approvals;
    this.records = records;
    this.writes = writes;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  // ---------------------------------------------------------------- 올리기

  @Transactional
  public Item create(
      CurrentAccount current,
      UUID recordId,
      int targetVersion,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    RecordAccess.Snapshot record = records.find(recordId, null);
    if (record == null || !permissions.allowed(current, "P-VIEW-CONTENT", record.projectId())) {
      audit.denied(current, "P-VIEW-CONTENT", recordId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    return writes.execute(
        new WriteCommand(current, record.projectId(), record.writeAction(), recordId, requestKey),
        new WriteStep<Item>() {
          private @Nullable ApprovalTarget target;

          @Override
          public void checkVersion() {
            records.lock(recordId);
            target = approvals.target(recordId);
            if (target == null) {
              throw new MlaaException(ErrorCode.NOT_VISIBLE);
            }
            if (target.latestVersion() != targetVersion) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
          }

          @Override
          public void validate() {
            ApprovalTarget checked = Objects.requireNonNull(target);
            // 결재를 요청할 수 있는 종류는 종류 정의가 정한다
            RecordAccess.KindTraits traits = records.kindTraits(checked.kind());
            if (traits == null
                || !traits.approvalRequest()
                || !checked.approvable()
                || checked.trashed()
                || mapper.projectArchived(checked.projectId())) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "결재를 요청할 수 없는 기록입니다");
            }
            if (checked.approved()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 승인된 버전입니다");
            }
            // 지금 버전이고 승인 전이므로 같은 사람의 앞선 요청은 아직 열려 있다 — 겹쳐 쌓지 않는다
            if (mapper.requestedBy(recordId, targetVersion, current.accountId())) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/target_version", "이미 결재를 요청한 버전입니다");
            }
          }

          @Override
          public Item apply() {
            UUID id = Ids.next();
            mapper.insert(
                id,
                current.organizationId(),
                Objects.requireNonNull(target).projectId(),
                recordId,
                targetVersion,
                current.accountId());
            return item(Objects.requireNonNull(mapper.find(id)));
          }

          @Override
          public UUID targetId(Item result) {
            return recordId;
          }

          @Override
          public Integer baseVersion() {
            return targetVersion;
          }

          @Override
          public Class<Item> resultType() {
            return Item.class;
          }
        });
  }

  // ---------------------------------------------------------------- 결재할 일

  /**
   * 프로젝트의 열린 요청 가운데 지금 계정이 그 프로젝트에서 기록 승인 행위를 가진 것 — 목록과 건수가 같은 거르기. 처리할 수 없는 요청(대상 휴지통 · 영구 삭제,
   * 프로젝트 보관, 승인 대상 아닌 종류)은 뺀다(요청 줄은 남는다).
   */
  @Transactional(readOnly = true)
  public Page open(CurrentAccount current, UUID projectId, int page, int size) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        projectId,
        () -> {
          scope.organization(current.organizationId());
          if (!mapper.projectExists(projectId)
              || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          if (page < 1 || !SIZES.contains(size)) {
            throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
          }
          if (!permissions.allowed(current, ApprovalService.ACTION, projectId)) {
            return new Page(List.of(), 0, page, size);
          }
          List<Item> items =
              mapper.open(projectId, size, (long) (page - 1) * size).stream()
                  .map(RecordApprovalRequestService::item)
                  .toList();
          return new Page(items, mapper.countOpen(projectId), page, size);
        });
  }

  /**
   * 기록 하나의 열린 요청 — 승인 권한과 무관하게 그 기록의 프로젝트에서 내용을 볼 수 있으면 읽는다(올린 사람이 자기 요청을 다시 본다). 볼 수 없으면 없는 기록으로
   * 답한다.
   */
  @Transactional(readOnly = true)
  public RecordPage onRecord(CurrentAccount current, UUID recordId) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        recordId,
        () -> {
          scope.organization(current.organizationId());
          RecordAccess.Snapshot record = records.find(recordId, null);
          if (record == null
              || !permissions.allowed(current, "P-VIEW-CONTENT", record.projectId())) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          List<Item> items =
              mapper.openOnRecord(recordId).stream()
                  .map(RecordApprovalRequestService::item)
                  .toList();
          return new RecordPage(items, items.size());
        });
  }

  /** 상태 계산 — 닫힘: 그 버전이 승인됨 / 낡음: 승인 안 된 채 대상이 새 버전이 됨 / 열림: 그 밖 */
  static Item item(ApprovalRequestRow row) {
    String status = row.closed() ? "닫힘" : row.targetVersion() < row.latestVersion() ? "낡음" : "열림";
    return new Item(
        row.id(),
        row.projectId(),
        row.targetId(),
        row.targetKind(),
        row.targetNo(),
        row.targetTitle(),
        row.targetVersion(),
        row.requesterId(),
        row.at(),
        status,
        row.closed() ? row.directApprovalId() : null);
  }

  /** 결재 요청 한 줄(없으면 null) — 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다 */
  @Nullable ApprovalRequestRow find(UUID requestId) {
    return mapper.find(requestId);
  }

  /** 승인 화면을 요청에서 열 때 — 그 요청이 열려 있고 화면이 보낸 대상 · 버전과 같아야 한다 */
  ApprovalRequestRow requireOpen(
      UUID requestId, @Nullable UUID targetId, int targetVersion, UUID projectId) {
    ApprovalRequestRow row = mapper.find(requestId);
    if (row == null || !row.projectId().equals(projectId)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/approval_request_id", "결재 요청을 찾을 수 없습니다");
    }
    if (!"열림".equals(item(row).status())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/approval_request_id", "닫혔거나 낡은 결재 요청입니다");
    }
    if (!row.targetId().equals(targetId) || row.targetVersion() != targetVersion) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/approval_request_id", "결재 요청의 대상 · 버전과 다릅니다");
    }
    return row;
  }
}
