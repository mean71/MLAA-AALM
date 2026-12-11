package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.changerequest.api.ChangeRequests;
import dev.mlaa.foundation.changerequest.domain.ChangeLine;
import dev.mlaa.foundation.changerequest.domain.ChangeRequestRow;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Change;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Changed;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Create;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.FieldPath;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Item;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Page;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Target;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.View;
import dev.mlaa.foundation.changerequest.mapper.ChangeRequestMapper;
import dev.mlaa.foundation.records.api.FieldChanges;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.ImpactPreviewPort;
import dev.mlaa.global.port.ProjectStatePort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 변경 요청 — 승인된 기록을 바꾸는 유일한 길.
 *
 * <p>올릴 때는 대상 기록이 바뀌지 않는다. 바뀌는 칸마다 새 값을 담아 두고, 승인자가 패스키를 다시 확인해 받은 승인으로 반영하면 그때 대상마다 새 버전이 생긴다. 반영할
 * 때 대상의 버전이 제안이 본 버전과 다르면 반영하지 않는다(덮어쓰지 않는다). 승인 하나는 한 번의 반영에만 쓰인다.
 */
@Service
public class ChangeRequestService implements ChangeRequests {

  private static final String PROPOSE = "P-CHANGE-PROPOSE";
  private static final String APPLY = "P-BASELINE-CHANGE";
  private static final String REJECT = "P-BASELINE-REJECT";

  /** 변경 요청 승인의 입력 열쇠 — 승인 화면 열기가 묶은 영향 지문 */
  private static final String IMPACT_INPUT = "impact_fingerprint";

  /** 목록이 받는 상태 — 서버가 계산해 내는 값과 같다 */
  private static final Set<String> STATUSES = Set.of("열림", "낡음", "반영됨", "반려됨");

  /** 목록에서 정렬할 수 있는 열(응답의 속성 이름) */
  private static final Set<String> SORTABLE =
      Set.of("at", "approval_at", "done_at", "status", "acc_id", "apply_kind");

  private static final Set<String> APPLY_KINDS = Set.of("승인본 변경", "제안 반영");

  private final ChangeRequestMapper mapper;
  private final RecordAccess records;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;
  private final ImpactPreviewService previews;
  private final ProjectStatePort projects;
  private final JsonMapper json = JsonMapper.builder().build();

  ChangeRequestService(
      ChangeRequestMapper mapper,
      RecordAccess records,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger,
      ImpactPreviewService previews,
      ProjectStatePort projects) {
    this.mapper = mapper;
    this.records = records;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.confirmations = confirmations;
    this.ledger = ledger;
    this.previews = previews;
    this.projects = projects;
  }

  @Transactional
  public Changed create(CurrentAccount current, UUID projectId, Create request) {
    return create(current, projectId, request, null);
  }

  @Override
  @Transactional
  public Changed create(
      CurrentAccount current,
      UUID projectId,
      Create request,
      RequestLedgerPort.@Nullable Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        PROPOSE,
        projectId,
        () -> createWork(current, projectId, request, requestKey));
  }

  private Changed createWork(
      CurrentAccount current,
      UUID projectId,
      Create request,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    Changed earlier = ledger.begin(current, requestKey, Changed.class);
    if (!permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, PROPOSE, projectId);
    if (earlier != null) {
      return earlier;
    }
    projects.requireWritable(projectId);
    UUID id = Ids.next();
    mapper.insert(
        id,
        current.organizationId(),
        projectId,
        current.accountId(),
        request.reason(),
        current.principalKind().origin(),
        current.connectionId());
    Set<UUID> seen = new HashSet<>();
    for (Target target : request.targets()) {
      if (!seen.add(target.targetId())) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "같은 기록을 두 번 넣을 수 없습니다");
      }
      RecordAccess.Snapshot snapshot = records.find(target.targetId(), null);
      if (snapshot == null || !snapshot.projectId().equals(projectId) || snapshot.trashed()) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "대상 기록을 찾을 수 없습니다");
      }
      // 제안자는 그 종류의 쓰기 권한이 있어야 한다 — 보기 권한만으로는 제안하지 못한다
      permissions.require(current, snapshot.writeAction(), projectId);
      if (snapshot.latestVersion() != target.seenVersion()) {
        throw new MlaaException(ErrorCode.VERSION_CONFLICT);
      }
      Map<String, @Nullable Object> changes = changes(target);
      // 새 버전이 될 값을 미리 검증한다 — 반영할 때 실패할 제안은 받지 않는다
      FieldChanges.Applied applied = apply(snapshot, changes);
      records.validate(projectId, snapshot.kind(), applied.title(), applied.values());
      mapper.insertTarget(id, current.organizationId(), target.targetId(), target.seenVersion());
      for (Map.Entry<String, @Nullable Object> change : changes.entrySet()) {
        mapper.insertField(
            id,
            current.organizationId(),
            target.targetId(),
            change.getKey(),
            json.writeValueAsString(change.getValue()));
      }
    }
    audit.allowed(current, PROPOSE, id);
    Changed changed = new Changed(id, 1);
    ledger.complete(current, requestKey, changed);
    return changed;
  }

  @Transactional
  public Changed applyRequest(
      CurrentAccount current, UUID id, UUID approvalId, RequestLedgerPort.Key requestKey) {
    return AuditLog.attempt(
        audit, current, APPLY, id, () -> applyRequestWork(current, id, approvalId, requestKey));
  }

  private Changed applyRequestWork(
      CurrentAccount current, UUID id, UUID approvalId, RequestLedgerPort.Key requestKey) {
    scope.organization(current.organizationId());
    Changed earlier = ledger.begin(current, requestKey, Changed.class);
    ChangeRequestRow row = visible(current, mapper.forUpdate(id));
    permissions.require(current, APPLY, row.projectId());
    if (earlier != null) {
      return earlier;
    }
    projects.requireWritable(row.projectId());
    if (!row.open()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 닫힌 변경 요청입니다");
    }
    // 받은 승인이 이 변경 요청에 대한, 지금 사람 세션 계정의, 아직 쓰지 않은 승인인가 — 공통 경계에서 효과 없이 먼저 본다.
    // 승인에 묶인 영향 지문은 대상을 잠근 뒤에야 다시 계산할 수 있어 여기서는 지문을 뺀 결속만 본다.
    ConfirmationPort.Binding unbound =
        new ConfirmationPort.Binding(APPLY, "변경 요청", id, 1, row.projectId(), null);
    confirmations.verifyExceptInputs(current, approvalId, unbound);
    Map<UUID, List<ChangeLine>> byTarget = new LinkedHashMap<>();
    for (ChangeLine line : mapper.lines(id)) {
      byTarget.computeIfAbsent(line.targetId(), key -> new ArrayList<>()).add(line);
    }
    // 대상 전체를 같은 순서로 잠근 뒤 승인본 유무를 판정한다. 판정 전에는 새 버전을 쓰지 않는다.
    for (UUID targetId : byTarget.keySet().stream().sorted().toList()) {
      records.lock(targetId);
    }
    Map<UUID, RecordAccess.Snapshot> snapshots = new LinkedHashMap<>();
    boolean hasApproved = false;
    boolean hasDraft = false;
    for (Map.Entry<UUID, List<ChangeLine>> entry : byTarget.entrySet()) {
      int seenVersion = entry.getValue().get(0).seenVersion();
      RecordAccess.Snapshot snapshot = records.find(entry.getKey(), null);
      if (snapshot == null || snapshot.trashed()) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "대상 기록이 없어졌습니다");
      }
      permissions.requireForAccount(
          current, row.accountId(), snapshot.writeAction(), row.projectId(), APPLY);
      if (snapshot.latestVersion() != seenVersion) {
        throw new MlaaException(ErrorCode.VERSION_CONFLICT);
      }
      hasApproved = hasApproved || snapshot.approvedVersion() != null;
      hasDraft = hasDraft || snapshot.approvedVersion() == null;
      snapshots.put(entry.getKey(), snapshot);
    }
    if (hasApproved && hasDraft) {
      // 감사 까닭의 기존 허용 값에는 혼합 반영 제한이 없어 비워 둔다.
      throw new MlaaException(
          ErrorCode.VALUE_CHECK_FAILED, "승인본이 있는 대상과 초안 대상이 섞인 변경 요청은 지금 반영할 수 없습니다");
    }
    // 잠근 뒤 1단계를 계산해 고정한다 — 쓰기 뒤에 다시 질의하지 않고 이 줄 그대로 재확인 대상을 연다(미리보기와 같은 계산)
    ImpactPreviewPort.Plan plan = previews.planForChangeRequest(id);
    // 승인 화면에서 본 영향과 지금 영향이 다르면 반영하지 않는다(업무 변경 0 · 승인 미소비 · 거부 감사)
    ConfirmationPort.Binding binding =
        new ConfirmationPort.Binding(
            APPLY, "변경 요청", id, 1, row.projectId(), Map.of(IMPACT_INPUT, plan.fingerprint()));
    confirmations.verifyInputs(current, approvalId, binding);
    Map<UUID, Integer> written = new LinkedHashMap<>();
    for (Map.Entry<UUID, RecordAccess.Snapshot> entry : snapshots.entrySet()) {
      List<ChangeLine> lines = byTarget.get(entry.getKey());
      int seenVersion = lines.get(0).seenVersion();
      RecordAccess.Snapshot snapshot = entry.getValue();
      Map<String, @Nullable Object> parsed = new LinkedHashMap<>();
      lines.forEach(
          line -> parsed.put(line.field(), json.readValue(line.newValue(), Object.class)));
      FieldChanges.Applied applied = apply(snapshot, parsed);
      // 그 사이 대상의 버전이 올랐으면 기록 엔진이 409로 막는다
      written.put(
          entry.getKey(),
          records.writeFromChangeRequest(
              current, entry.getKey(), seenVersion, applied.title(), applied.values(), id));
    }
    mapper.markApplied(id, approvalId, hasApproved ? "승인본 변경" : "제안 반영");
    // 함께 반영된 대상 사이의 옛 판 연결은 끊고 새 판으로 다시 잇는다 — 서로 재확인을 만들지 않는다
    previews.relink(current.organizationId(), written);
    if (hasApproved) {
      // 승인본 변경으로 반영된 새 판은 승인본이다 — 옛 판을 가리키던 쪽에 계획 줄대로 재확인 대상을 연다
      previews.open(current.organizationId(), plan);
    }
    confirmations.consume(current, approvalId, binding, requestKey.value());
    audit.allowed(current, APPLY, id);
    Changed changed = new Changed(id, 1);
    ledger.complete(current, requestKey, changed);
    return changed;
  }

  @Transactional
  public Changed reject(CurrentAccount current, UUID id, @Nullable String reason) {
    return reject(current, id, reason, null);
  }

  @Transactional
  public Changed reject(
      CurrentAccount current,
      UUID id,
      @Nullable String reason,
      RequestLedgerPort.@Nullable Key requestKey) {
    return AuditLog.attempt(
        audit, current, REJECT, id, () -> rejectWork(current, id, reason, requestKey));
  }

  private Changed rejectWork(
      CurrentAccount current,
      UUID id,
      @Nullable String reason,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    Changed earlier = ledger.begin(current, requestKey, Changed.class);
    ChangeRequestRow row = visible(current, mapper.forUpdate(id));
    permissions.require(current, REJECT, row.projectId());
    if (earlier != null) {
      return earlier;
    }
    projects.requireWritable(row.projectId());
    if (!row.open()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 닫힌 변경 요청입니다");
    }
    mapper.markRejected(id, reason == null || reason.isBlank() ? null : reason.strip());
    audit.allowed(current, REJECT, id);
    Changed changed = new Changed(id, 1);
    ledger.complete(current, requestKey, changed);
    return changed;
  }

  @Override
  @Transactional(readOnly = true)
  public View get(CurrentAccount current, UUID id) {
    return AuditLog.attempt(audit, current, "P-VIEW-CONTENT", id, () -> getWork(current, id));
  }

  private View getWork(CurrentAccount current, UUID id) {
    scope.organization(current.organizationId());
    return view(visible(current, mapper.find(id)));
  }

  @Override
  @Transactional(readOnly = true)
  public Page list(CurrentAccount current, UUID projectId, ListQuery query) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-CONTENT", projectId, () -> listWork(current, projectId, query));
  }

  private Page listWork(CurrentAccount current, UUID projectId, ListQuery query) {
    scope.organization(current.organizationId());
    if (!permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String status = blankToNull(query.status());
    if (status != null && !STATUSES.contains(status)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/status", "상태는 열림 · 낡음 · 반영됨 · 반려됨 가운데 하나입니다");
    }
    String kind = blankToNull(query.kind());
    ColumnRules rules = ColumnRules.of(query.filter());
    ListConditions conditions =
        ListConditions.of(
            query.search(),
            null,
            query.sort(),
            query.group(),
            query.page(),
            query.size(),
            SORTABLE);
    List<Item> items =
        mapper
            .list(
                projectId,
                kind,
                query.targetId(),
                status,
                rules.accountId(),
                rules.applyKind(),
                conditions)
            .stream()
            .map(this::item)
            .toList();
    return new Page(
        items,
        mapper.count(
            projectId,
            kind,
            query.targetId(),
            status,
            rules.accountId(),
            rules.applyKind(),
            conditions),
        conditions.page(),
        conditions.size());
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  private ChangeRequestRow visible(CurrentAccount current, @Nullable ChangeRequestRow row) {
    if (row == null || !permissions.allowed(current, "P-VIEW-CONTENT", row.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return row;
  }

  private View view(ChangeRequestRow row) {
    Map<UUID, List<ChangeLine>> byTarget = new LinkedHashMap<>();
    for (ChangeLine line : mapper.lines(row.id())) {
      byTarget.computeIfAbsent(line.targetId(), key -> new ArrayList<>()).add(line);
    }
    List<Target> targets = new ArrayList<>();
    for (Map.Entry<UUID, List<ChangeLine>> entry : byTarget.entrySet()) {
      int seenVersion = entry.getValue().get(0).seenVersion();
      // 지금 값은 제안이 본 버전에서 읽는다 — 반영된 뒤에도 「무엇에서 무엇으로」가 그대로 보인다
      RecordAccess.Snapshot seen = records.find(entry.getKey(), seenVersion);
      List<Change> changes = new ArrayList<>();
      for (ChangeLine line : entry.getValue()) {
        FieldPath path = parse(line.field());
        changes.add(
            new Change(
                path,
                seen == null ? null : read(seen, path),
                json.readValue(line.newValue(), Object.class)));
      }
      targets.add(new Target(entry.getKey(), seenVersion, changes));
    }
    return new View(
        row.id(),
        row.status(),
        row.accountId(),
        row.reason(),
        row.at(),
        row.approvalId(),
        row.approvalAt(),
        doneAt(row),
        row.rejectReason(),
        row.rejectedAt(),
        targets);
  }

  private Item item(ChangeRequestRow row) {
    return new Item(
        row.id(),
        row.status(),
        row.accountId(),
        row.reason(),
        row.at(),
        row.approvalId(),
        row.approvalAt(),
        doneAt(row),
        row.rejectReason(),
        row.applyKind(),
        view(row).targets());
  }

  private static @Nullable OffsetDateTime doneAt(ChangeRequestRow row) {
    return row.rejectedAt() != null ? row.rejectedAt() : row.approvalAt();
  }

  // ---------------------------------------------------------------- 칸 경로와 값 얹기(기록 엔진의 한 꼴)

  /** 한 대상의 바뀌는 칸 — 경로 글 → 새 값 */
  private static Map<String, @Nullable Object> changes(Target target) {
    List<FieldChanges.Change> list = new ArrayList<>();
    for (Change change : target.changes()) {
      list.add(new FieldChanges.Change(path(change.path()), change.newValue()));
    }
    return FieldChanges.keyed(list);
  }

  private static FieldChanges.Path path(FieldPath path) {
    return new FieldChanges.Path(path.field(), path.array(), path.lineId(), path.clientLineKey());
  }

  private static FieldPath parse(String field) {
    FieldChanges.Path path = FieldChanges.parse(field);
    return new FieldPath(path.field(), path.array(), path.lineId(), path.clientLineKey());
  }

  private static FieldChanges.Applied apply(
      RecordAccess.Snapshot snapshot, Map<String, @Nullable Object> changes) {
    return FieldChanges.apply(snapshot.title(), snapshot.values(), changes);
  }

  /** 제안이 본 버전의 값 — 줄 하나면 그 줄 전체, 새 줄이면 없음, 배열 전체면 그 배열 */
  private static @Nullable Object read(RecordAccess.Snapshot snapshot, FieldPath path) {
    return FieldChanges.read(snapshot.title(), snapshot.values(), path(path));
  }

  /** 열 규칙 거르기 — 올린 사람 · 반영 종류의 「같음」만 받는다. 그 밖의 규칙은 조용히 버리지 않고 거부한다 */
  private record ColumnRules(@Nullable UUID accountId, @Nullable String applyKind) {

    private static final String BY_ACCOUNT = "acc_id:eq:";
    private static final String BY_APPLY_KIND = "apply_kind:eq:";

    static ColumnRules of(@Nullable List<String> filter) {
      UUID accountId = null;
      String applyKind = null;
      for (String rule : filter == null ? List.<String>of() : filter) {
        if (rule == null || rule.isBlank()) {
          continue;
        }
        if (rule.startsWith(BY_ACCOUNT) && accountId == null) {
          accountId = account(rule.substring(BY_ACCOUNT.length()));
        } else if (rule.startsWith(BY_APPLY_KIND) && applyKind == null) {
          applyKind = rule.substring(BY_APPLY_KIND.length());
          if (!APPLY_KINDS.contains(applyKind)) {
            throw refused("반영 종류는 승인본 변경 · 제안 반영 가운데 하나입니다");
          }
        } else {
          throw refused("거를 수 있는 열은 올린 사람(acc_id) · 반영 종류(apply_kind)의 같음(eq) 하나씩입니다");
        }
      }
      return new ColumnRules(accountId, applyKind);
    }

    private static UUID account(String value) {
      try {
        return UUID.fromString(value);
      } catch (IllegalArgumentException e) {
        throw refused("올린 사람은 계정 ID로 거릅니다");
      }
    }

    private static MlaaException refused(String message) {
      return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/filter", message);
    }
  }
}
