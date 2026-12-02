package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.audit.api.AuditLog;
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
import java.util.TreeMap;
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
public class ChangeRequestService {

  private static final String PROPOSE = "P-CHANGE-PROPOSE";
  private static final String APPLY = "P-BASELINE-CHANGE";
  private static final String REJECT = "P-BASELINE-REJECT";
  private static final String TITLE = "title";
  private static final String LINE_ID = "line_id";
  private static final String CLIENT_KEY = "client_line_key";

  /** 변경 요청 승인의 입력 열쇠 — 승인 화면 열기가 묶은 영향 지문 */
  private static final String IMPACT_INPUT = "impact_fingerprint";

  /** 목록이 받는 상태 — 서버가 계산해 내는 값과 같다 */
  private static final Set<String> STATUSES = Set.of("열림", "낡음", "반영됨", "반려됨");

  /** 목록에서 정렬할 수 있는 열(응답의 속성 이름) */
  private static final Set<String> SORTABLE = Set.of("at", "approval_at", "done_at", "status");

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
    mapper.insert(id, current.organizationId(), projectId, current.accountId(), request.reason());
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
      Applied applied = apply(snapshot, changes);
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
      Applied applied = apply(snapshot, parsed);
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

  @Transactional(readOnly = true)
  public View get(CurrentAccount current, UUID id) {
    return AuditLog.attempt(audit, current, "P-VIEW-CONTENT", id, () -> getWork(current, id));
  }

  private View getWork(CurrentAccount current, UUID id) {
    scope.organization(current.organizationId());
    return view(visible(current, mapper.find(id)));
  }

  /**
   * 목록 조건 — 대상 종류 · 대상 기록 · 상태와 공통 목록 조건.
   *
   * @param kind 대상 기록 종류(대상 줄 가운데 하나라도 그 종류면)
   * @param targetId 대상 기록(대상 줄 가운데 하나라도 그 기록이면)
   * @param status 상태(열림 · 낡음 · 반영됨 · 반려됨)
   * @param search 찾기 글자
   * @param filter 열 규칙(받지 않음)
   * @param sort 정렬
   * @param group 묶기(받지 않음)
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record ListQuery(
      @Nullable String kind,
      @Nullable UUID targetId,
      @Nullable String status,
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
    if (!permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String status = blankToNull(query.status());
    if (status != null && !STATUSES.contains(status)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/status", "상태는 열림 · 낡음 · 반영됨 · 반려됨 가운데 하나입니다");
    }
    String kind = blankToNull(query.kind());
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
        mapper.list(projectId, kind, query.targetId(), status, conditions).stream()
            .map(this::item)
            .toList();
    return new Page(
        items,
        mapper.count(projectId, kind, query.targetId(), status, conditions),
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

  // ---------------------------------------------------------------- 칸 경로와 값 얹기

  /**
   * 바뀐 값을 얹은 결과.
   *
   * @param title 제목
   * @param values 값 묶음
   */
  private record Applied(@Nullable String title, Map<String, Object> values) {}

  /**
   * 한 대상의 바뀌는 칸 — 경로 글 → 새 값. 같은 경로를 두 번 쓰거나, 줄 하나를 빼거나 통째로 바꾸면서 그 줄의 칸을 고치거나, 배열 전체를 바꾸면서 그 배열의 줄을
   * 건드리면 받지 않는다.
   */
  private static Map<String, @Nullable Object> changes(Target target) {
    Map<String, @Nullable Object> changes = new LinkedHashMap<>();
    for (Change change : target.changes()) {
      String key = path(change.path());
      if (changes.containsKey(key)) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "같은 칸을 두 번 넣을 수 없습니다");
      }
      changes.put(key, change.newValue());
    }
    Set<String> wholeLines = new HashSet<>();
    Set<String> wholeArrays = new HashSet<>();
    for (String key : changes.keySet()) {
      FieldPath path = parse(key);
      if (path.array() != null && path.field() == null) {
        if (path.lineId() != null) {
          wholeLines.add(path.array() + "#" + path.lineId());
        } else if (path.clientLineKey() == null) {
          wholeArrays.add(path.array());
        }
      }
    }
    for (String key : changes.keySet()) {
      FieldPath path = parse(key);
      String array = path.array();
      if (array == null) {
        continue;
      }
      boolean lineField = path.field() != null && path.lineId() != null;
      boolean underWholeArray =
          wholeArrays.contains(array) && (path.lineId() != null || path.clientLineKey() != null);
      if ((lineField && wholeLines.contains(array + "#" + path.lineId())) || underWholeArray) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "빼거나 통째로 바꾸는 줄의 칸을 함께 고칠 수 없습니다");
      }
    }
    return changes;
  }

  /**
   * 글로 적은 칸 경로 — 머리의 칸 「속성」, 줄의 칸 「배열#줄 ID#속성」, 줄 하나 「배열#줄 ID#」, 새 줄 「배열#+임시 열쇠#」, 배열 전체 「배열##」(#은
   * 속성 이름 · 배열 이름 · 임시 열쇠에 쓰지 않는 글자다).
   */
  private static String path(FieldPath path) {
    String field = path.field();
    String array = path.array();
    Integer lineId = path.lineId();
    String key = path.clientLineKey();
    boolean valid;
    if (array == null) {
      valid = field != null && lineId == null && key == null;
    } else if (lineId != null) {
      valid = key == null;
    } else {
      // 새 줄 · 배열 전체는 줄을 통째로 가리킨다 — 칸 이름을 함께 쓰지 않는다
      valid = field == null;
    }
    if (!valid
        || (field != null && field.contains("#"))
        || (array != null && array.contains("#"))
        || (key != null && key.contains("#"))) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "칸 경로가 맞지 않습니다");
    }
    if (array == null) {
      return java.util.Objects.requireNonNull(field);
    }
    String line = lineId != null ? String.valueOf(lineId) : key != null ? "+" + key : "";
    return array + "#" + line + "#" + (field == null ? "" : field);
  }

  private static FieldPath parse(String field) {
    String[] parts = field.split("#", -1);
    if (parts.length != 3) {
      return new FieldPath(field, null, null);
    }
    String line = parts[1];
    String name = parts[2].isEmpty() ? null : parts[2];
    if (line.startsWith("+")) {
      return new FieldPath(name, parts[0], null, line.substring(1));
    }
    return new FieldPath(name, parts[0], line.isEmpty() ? null : Integer.valueOf(line), null);
  }

  /**
   * 기록의 지금 값에 바뀌는 칸을 얹는다. 줄의 칸은 그 줄 ID의 줄에만(없는 줄이면 받지 않는다), 줄 하나는 빼거나(새 값 비움) 통째로 바꾸고, 새 줄은 배열 끝에
   * 임시 열쇠 차례로 붙인다(새 줄 ID는 기록 엔진이 매긴다).
   */
  private static Applied apply(
      RecordAccess.Snapshot snapshot, Map<String, @Nullable Object> changes) {
    String title = snapshot.title();
    Map<String, Object> values = new LinkedHashMap<>(snapshot.values());
    Map<String, Map<String, Object>> added = new TreeMap<>();
    for (Map.Entry<String, @Nullable Object> change : changes.entrySet()) {
      FieldPath path = parse(change.getKey());
      Object value = change.getValue();
      String array = path.array();
      String field = path.field();
      Integer lineId = path.lineId();
      String key = path.clientLineKey();
      if (array == null) {
        if (TITLE.equals(field)) {
          title = value == null ? null : String.valueOf(value);
        } else if (field != null) {
          put(values, field, value);
        }
      } else if (key != null) {
        if (!(value instanceof Map<?, ?> map)) {
          throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "더하는 줄은 줄 전체를 값으로 보냅니다");
        }
        Map<String, Object> line = copy(map);
        line.remove(LINE_ID);
        line.put(CLIENT_KEY, key);
        added.put(array + "#" + key, line);
      } else if (lineId == null) {
        put(values, array, value);
      } else if (field == null) {
        replaceLine(values, array, lineId, value);
      } else {
        put(line(values, array, lineId), field, value);
      }
    }
    for (Map.Entry<String, Map<String, Object>> entry : added.entrySet()) {
      String array = entry.getKey().substring(0, entry.getKey().indexOf('#'));
      List<Object> copy =
          values.get(array) instanceof List<?> list ? new ArrayList<>(list) : new ArrayList<>();
      copy.add(entry.getValue());
      values.put(array, copy);
    }
    return new Applied(title, values);
  }

  private static Map<String, Object> copy(Map<?, ?> map) {
    Map<String, Object> line = new LinkedHashMap<>();
    map.forEach((key, value) -> line.put(String.valueOf(key), value));
    return line;
  }

  private static void put(Map<String, Object> target, String field, @Nullable Object value) {
    if (value == null) {
      target.remove(field);
    } else {
      target.put(field, value);
    }
  }

  /** 그 배열에서 그 줄 ID의 줄을 빼거나(값 비움) 새 묶음으로 통째로 바꾼다 — 줄 ID는 그대로 */
  private static void replaceLine(
      Map<String, Object> values, String array, Integer lineId, @Nullable Object value) {
    if (value != null && !(value instanceof Map<?, ?>)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "줄을 바꿀 때는 줄 전체를 값으로 보냅니다");
    }
    if (values.get(array) instanceof List<?> list) {
      List<Object> copy = new ArrayList<>(list);
      for (int i = 0; i < copy.size(); i++) {
        if (copy.get(i) instanceof Map<?, ?> map && lineId.equals(map.get(LINE_ID))) {
          if (value instanceof Map<?, ?> next) {
            Map<String, Object> line = copy(next);
            line.remove(CLIENT_KEY);
            line.put(LINE_ID, lineId);
            copy.set(i, line);
          } else {
            copy.remove(i);
          }
          values.put(array, copy);
          return;
        }
      }
    }
    throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "바꾸려는 줄이 없습니다");
  }

  /** 그 배열에서 그 줄 ID의 줄을 찾아, 고칠 수 있는 사본으로 바꿔 끼우고 돌려준다 */
  private static Map<String, Object> line(
      Map<String, Object> values, String array, Integer lineId) {
    if (values.get(array) instanceof List<?> list) {
      List<Object> copy = new ArrayList<>(list);
      for (int i = 0; i < copy.size(); i++) {
        if (copy.get(i) instanceof Map<?, ?> map && lineId.equals(map.get(LINE_ID))) {
          Map<String, Object> line = copy(map);
          copy.set(i, line);
          values.put(array, copy);
          return line;
        }
      }
    }
    throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "바꾸려는 줄이 없습니다");
  }

  /** 제안이 본 버전의 값 — 줄 하나면 그 줄 전체, 새 줄이면 없음, 배열 전체면 그 배열 */
  private static @Nullable Object read(RecordAccess.Snapshot snapshot, FieldPath path) {
    String array = path.array();
    String field = path.field();
    Integer lineId = path.lineId();
    if (array == null) {
      return TITLE.equals(field) ? snapshot.title() : snapshot.values().get(field);
    }
    if (path.clientLineKey() != null) {
      return null;
    }
    if (lineId == null) {
      return snapshot.values().get(array);
    }
    if (snapshot.values().get(array) instanceof List<?> list) {
      for (Object item : list) {
        if (item instanceof Map<?, ?> map && lineId.equals(map.get(LINE_ID))) {
          return field == null ? map : map.get(field);
        }
      }
    }
    return null;
  }
}
