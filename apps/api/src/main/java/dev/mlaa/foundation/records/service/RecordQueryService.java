package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.records.api.RecordAccess.HeadTable;
import dev.mlaa.foundation.records.api.RecordAccess.KindTraits;
import dev.mlaa.foundation.records.api.RecordAccess.LastChange;
import dev.mlaa.foundation.records.api.RecordAccess.Snapshot;
import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.domain.ReferrerRow;
import dev.mlaa.foundation.records.dto.RecordDtos.Comparison;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.dto.RecordDtos.Referrer;
import dev.mlaa.foundation.records.dto.RecordDtos.ReferrerPage;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionItem;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 기록 엔진의 종류 무관 읽기 — 상세 · 두 판 비교 · 목록 · 버전 목록 · 가리키는 기록, 그리고 다른 모듈이 쓰는 읽기 면(스냅숏 · 머리 표 · 종류 성질 · 마지막
 * 바뀜). 쓰기 입구(RecordService)를 받지 않는다 — 넘기는 방향은 쓰기 입구 → 여기 하나
 */
@Service
public class RecordQueryService implements RecordReads {

  /** 기록 목록에서 정렬할 수 있는 열 */
  private static final Set<String> RECORD_SORT =
      Set.of("no", "title", "version", "kind", "trashed_at");

  /** 버전 목록에서 정렬할 수 있는 열 */
  private static final Set<String> VERSION_SORT = Set.of("ver", "record_version_at", "origin");

  private final RecordMapper mapper;
  private final KindRegistry kinds;
  private final DbScope scope;
  private final AuditLog audit;
  private final RecordVisibility visibility;
  private final RecordViews views;

  RecordQueryService(
      RecordMapper mapper,
      KindRegistry kinds,
      DbScope scope,
      AuditLog audit,
      RecordVisibility visibility,
      RecordViews views) {
    this.mapper = mapper;
    this.kinds = kinds;
    this.scope = scope;
    this.audit = audit;
    this.visibility = visibility;
    this.views = views;
  }

  @Transactional(readOnly = true)
  public RecordView get(CurrentAccount current, UUID recordId) {
    return get(current, recordId, null);
  }

  /** 지금 버전(version이 없으면)이나 그 버전 하나 — 없는 버전은 404. 승인본 버전은 기록의 것 그대로 */
  @Override
  @Transactional(readOnly = true)
  public RecordView get(CurrentAccount current, UUID recordId, @Nullable Integer version) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-CONTENT", recordId, () -> getWork(current, recordId, version));
  }

  private RecordView getWork(CurrentAccount current, UUID recordId, @Nullable Integer version) {
    scope.organization(current.organizationId());
    return views.view(visibility.visible(current, recordId, version), true);
  }

  /** 두 판 비교(from → to) — 없는 버전은 404 */
  @Override
  @Transactional(readOnly = true)
  public Comparison compare(CurrentAccount current, UUID recordId, int fromVersion, int toVersion) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        recordId,
        () -> {
          scope.organization(current.organizationId());
          RecordView from = views.view(visibility.visible(current, recordId, fromVersion), true);
          RecordView to = views.view(visibility.visible(current, recordId, toVersion), true);
          return new Comparison(
              VersionDiff.between(from, to), fromVersion, toVersion, to.approvedVersion());
        });
  }

  @Override
  @Transactional(readOnly = true)
  public RecordPage list(
      CurrentAccount current,
      UUID projectId,
      @Nullable String kind,
      boolean withLines,
      boolean trash,
      Map<String, @Nullable String> unsupported,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    scope.organization(current.organizationId());
    visibility.requireVisible(current, projectId);
    // 계약에 있으나 아직 서버가 거르지 않는 조건은 거른 것처럼 보이지 않게 거부한다
    for (Map.Entry<String, @Nullable String> condition : unsupported.entrySet()) {
      String value = condition.getValue();
      if (value != null && !value.isBlank()) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/" + condition.getKey(), "이 목록에서 아직 지원하지 않는 조건입니다");
      }
    }
    ListConditions conditions =
        ListConditions.of(search, filter, sort, group, page, size, RECORD_SORT);
    List<RecordView> items =
        views.views(mapper.records(projectId, kind, trash, conditions), withLines);
    return new RecordPage(
        items,
        mapper.countRecords(projectId, kind, trash, conditions),
        conditions.page(),
        conditions.size());
  }

  @Override
  @Transactional(readOnly = true)
  public VersionPage versions(
      CurrentAccount current,
      UUID recordId,
      @Nullable UUID versionRecordId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    scope.organization(current.organizationId());
    visibility.visible(current, recordId, null);
    if (versionRecordId != null && !versionRecordId.equals(recordId)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/rec_id", "버전의 기록은 경로의 기록과 같아야 합니다");
    }
    ListConditions conditions =
        ListConditions.of(search, filter, sort, group, page, size, VERSION_SORT);
    List<VersionItem> items =
        mapper.versions(recordId, conditions).stream()
            .map(row ->
                new VersionItem(
                    row.version(),
                    row.accountId(),
                    row.at(),
                    row.origin(),
                    row.proposalId(),
                    row.importRunId(),
                    row.approved(),
                    row.archived()))
            .toList();
    return new VersionPage(
        items, mapper.countVersions(recordId, conditions), conditions.page(), conditions.size());
  }

  /** 이 기록을 추적 링크나 본문 인용으로 가리키는 같은 프로젝트의 지금 기록(휴지통 빼고) — 지우기 확인에 보인다 */
  @Transactional(readOnly = true)
  public ReferrerPage referrers(CurrentAccount current, UUID recordId, ListConditions conditions) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        recordId,
        () -> {
          scope.organization(current.organizationId());
          RecordRow row = visibility.visible(current, recordId, null);
          String search = conditions.search();
          List<Referrer> items =
              mapper
                  .referrers(
                      recordId, row.projectId(), search, conditions.size(), conditions.offset())
                  .stream()
                  .map(RecordQueryService::referrer)
                  .toList();
          return new ReferrerPage(
              items,
              mapper.countReferrers(recordId, row.projectId(), search),
              conditions.page(),
              conditions.size());
        });
  }

  private static Referrer referrer(ReferrerRow row) {
    return new Referrer(
        row.fromId(),
        row.kind(),
        row.no(),
        row.title(),
        row.linkKind(),
        row.field(),
        row.toVersion(),
        row.toClause(),
        row.targetItem(),
        row.targetVersion(),
        row.recheckTargetId(),
        row.close());
  }

  // ---------------------------------------------------------------- 다른 모듈이 쓰는 면(RecordService가 넘김)

  @Transactional(propagation = Propagation.MANDATORY)
  public @Nullable Snapshot find(UUID recordId, @Nullable Integer version) {
    RecordRow row = mapper.record(recordId, version);
    KindRule rule = row == null ? null : mapper.kindRule(row.projectId(), row.kind());
    if (row == null || rule == null) {
      return null;
    }
    RecordView view = views.view(row, true);
    return new Snapshot(
        row.id(),
        row.projectId(),
        row.kind(),
        row.version(),
        row.latestVersion(),
        row.approvedVersion(),
        row.trashedAt() != null,
        row.title(),
        view.fieldValues(),
        rule.action(),
        row.description(),
        row.gitLink());
  }

  public @Nullable HeadTable headTable(String kind) {
    KindDefinition definition = kinds.find(kind);
    KindDefinition.HeadStore store = definition == null ? null : definition.store();
    return store == null ? null : new HeadTable(store.table(), store.columns());
  }

  public @Nullable KindTraits kindTraits(String kind) {
    KindDefinition definition = kinds.find(kind);
    return definition == null
        ? null
        : new KindTraits(definition.canAssign(), definition.canRequestApproval());
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public List<LastChange> lastChanges(
      UUID projectId, @Nullable String kind, @Nullable OffsetDateTime after, int limit) {
    return mapper.lastChanges(projectId, kind, after, Math.max(1, Math.min(limit, 500))).stream()
        .map(row ->
            new LastChange(
                row.id(),
                row.kind(),
                row.no(),
                row.latestVersion(),
                row.changedAt(),
                row.trashed()))
        .toList();
  }
}
