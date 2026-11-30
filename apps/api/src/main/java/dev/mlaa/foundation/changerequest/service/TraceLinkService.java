package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.changerequest.domain.TraceLinkRow;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Changed;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Item;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Page;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Write;
import dev.mlaa.foundation.changerequest.mapper.TraceLinkMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.spi.FieldReferences;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 추적 링크 — 기록과 기록을 ID와 그때의 버전으로 잇는다.
 *
 * <p>사람이 잇는 연결과, 칸이 다른 기록을 가리켜서 생기는 연결(칸 참조)이 한 표에 있다. 끊으면 지우지 않고 끊은 때를 적는다. 칸 참조 연결은 사람이 끊지 못하고, 그
 * 칸을 고친 새 버전이 들어올 때 기록 엔진이 맞춘다. 상대가 그 뒤에 새 버전이 됐으면 「낡은 버전 참조」로 보인다(계산).
 */
@Service
public class TraceLinkService implements FieldReferences {

  /** 지금 지은 종류만 받는다 — 나머지 종류는 저마다의 검사(이유 필수 · 판정 · 줄 고르기)와 함께 그 쪽을 지을 때 연다 */
  private static final Set<String> KINDS = Set.of("관련", "근거", "만족", "대체", "보완", "포함", "출처");

  private final TraceLinkMapper mapper;
  private final RecordAccess records;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;

  TraceLinkService(
      TraceLinkMapper mapper,
      @Lazy RecordAccess records,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope) {
    this.mapper = mapper;
    this.records = records;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional
  public Changed write(CurrentAccount current, Write request) {
    return AuditLog.attempt(
        audit,
        current,
        attemptAction(current, request),
        request.fromId() == null ? request.id() : request.fromId(),
        () -> writeWork(current, request));
  }

  private Changed writeWork(CurrentAccount current, Write request) {
    scope.organization(current.organizationId());
    if (!current.kind().equals("작업")) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "업무 기록의 추적 링크는 업무 계정으로 다룹니다");
    }
    if (request.toId() == null) {
      return end(current, request.id());
    }
    return link(current, request);
  }

  private String attemptAction(CurrentAccount current, Write request) {
    scope.organization(current.organizationId());
    UUID fromId = request.fromId();
    if (fromId == null && request.id() != null) {
      TraceLinkRow link = mapper.find(request.id());
      fromId = link == null ? null : link.fromId();
    }
    RecordAccess.Snapshot from = fromId == null ? null : records.find(fromId, null);
    return from == null ? "P-VIEW-CONTENT" : from.writeAction();
  }

  private Changed link(CurrentAccount current, Write request) {
    UUID fromId = request.fromId();
    UUID toId = request.toId();
    String kind = request.kind();
    if (fromId == null || toId == null || kind == null) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "출발 기록 · 상대 기록 · 링크 종류가 필요합니다");
    }
    RecordAccess.Snapshot from = visible(current, fromId);
    // 출발 기록의 고치기 규칙으로 판정한다. 상대 기록을 볼 수 없으면 잇지 못한다
    permissions.require(current, from.writeAction(), from.projectId(), from.id());
    RecordAccess.Snapshot to = records.find(toId, null);
    if (to == null
        || to.trashed()
        || !permissions.allowed(current, "P-VIEW-CONTENT", to.projectId())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "상대 기록을 찾을 수 없습니다");
    }
    if (from.trashed()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있는 기록에는 잇지 못합니다");
    }
    if (!KINDS.contains(kind)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "아직 받지 않는 링크 종류입니다");
    }
    if (fromId.equals(toId)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "자기 자신에게는 잇지 못합니다");
    }
    if (!from.projectId().equals(to.projectId())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "같은 프로젝트의 기록끼리만 잇습니다");
    }
    if (mapper.openExists(fromId, toId, kind)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 이어져 있습니다");
    }
    UUID id = request.id() == null ? Ids.next() : request.id();
    mapper.insert(
        id,
        current.organizationId(),
        fromId,
        toId,
        to.latestVersion(),
        kind,
        blankToNull(request.toClause()),
        blankToNull(request.reason()),
        null,
        null);
    audit.allowed(current, from.writeAction(), id);
    return new Changed(id);
  }

  private Changed end(CurrentAccount current, @Nullable UUID id) {
    TraceLinkRow row = id == null ? null : mapper.find(id);
    if (id == null || row == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    RecordAccess.Snapshot from = visible(current, row.fromId());
    permissions.require(current, from.writeAction(), from.projectId(), from.id());
    if (row.fromField() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "칸이 가리켜서 생긴 연결은 그 칸을 고쳐서 끊습니다");
    }
    if (mapper.end(id) != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 끊은 연결입니다");
    }
    audit.allowed(current, from.writeAction(), id);
    return new Changed(id);
  }

  @Transactional(readOnly = true)
  public Page list(CurrentAccount current, UUID recordId, boolean withEnded) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-CONTENT", recordId, () -> listWork(current, recordId, withEnded));
  }

  private Page listWork(CurrentAccount current, UUID recordId, boolean withEnded) {
    scope.organization(current.organizationId());
    visible(current, recordId);
    List<Item> items = new ArrayList<>();
    for (TraceLinkRow row : mapper.ofRecord(recordId, withEnded)) {
      items.add(
          new Item(
              row.id(),
              row.kind(),
              row.fromId(),
              row.fromVersion(),
              row.toId(),
              row.toVersion(),
              row.toPubId(),
              row.fromItem(),
              row.toItem(),
              row.toClause(),
              row.fromField(),
              row.endedAt(),
              row.toLatest() > row.toVersion(),
              row.toArchived(),
              row.otherKind(),
              row.toLatest()));
    }
    return new Page(items, items.size(), 1, Math.max(items.size(), 1));
  }

  // ---------------------------------------------------------------- 칸 참조(기록 엔진이 부른다)

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void sync(UUID organizationId, UUID recordId, int version, List<Reference> references) {
    List<String> keep = new ArrayList<>();
    for (Reference reference : references) {
      keep.add(reference.field() + '\u0001' + reference.toId() + '\u0001' + reference.linkKind());
    }
    // 대상이 바뀌었거나 칸이 빈 연결은 끊고, 같은 대상이면 그대로 둔다(이을 때의 버전도 그대로)
    mapper.endFieldReferences(recordId, keep);
    for (Reference reference : references) {
      if (mapper.fieldReferenceExists(
          recordId, reference.field(), reference.toId(), reference.linkKind())) {
        continue;
      }
      Integer toVersion = mapper.latestVersion(reference.toId());
      if (toVersion == null) {
        throw new IllegalStateException("가리키는 기록의 버전이 없다");
      }
      mapper.insert(
          Ids.next(),
          organizationId,
          recordId,
          reference.toId(),
          toVersion,
          reference.linkKind(),
          null,
          null,
          reference.field(),
          version);
    }
  }

  private RecordAccess.Snapshot visible(CurrentAccount current, UUID recordId) {
    RecordAccess.Snapshot snapshot = records.find(recordId, null);
    if (snapshot == null || !permissions.allowed(current, "P-VIEW-CONTENT", snapshot.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return snapshot;
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }
}
