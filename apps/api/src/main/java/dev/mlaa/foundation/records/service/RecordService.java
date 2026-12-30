package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.FieldChanges;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.api.RecordWrites;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.domain.RecordVersionKey;
import dev.mlaa.foundation.records.domain.RequirementExtra;
import dev.mlaa.foundation.records.domain.RequirementQuery;
import dev.mlaa.foundation.records.dto.RecordDtos.AreaItem;
import dev.mlaa.foundation.records.dto.RecordDtos.AreaPage;
import dev.mlaa.foundation.records.dto.RecordDtos.Comparison;
import dev.mlaa.foundation.records.dto.RecordDtos.Match;
import dev.mlaa.foundation.records.dto.RecordDtos.Moved;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.dto.RecordDtos.RequirementItem;
import dev.mlaa.foundation.records.dto.RecordDtos.RequirementPage;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.dto.RecordDtos.ShownAssignee;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.foundation.records.spi.VersionFollowers;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 기록 엔진 — 종류가 달라도 같은 틀로 쓴다: 권한 판정 → 종류 정의로 검증 → 새 버전 넣기 → 감사.
 *
 * <p>버전은 고치지 않는다. 고치면 새 버전을 넣는다. 화면이 본 버전이 지금 버전과 다르면 저장하지 않는다(덮어쓰지 않는다). 승인된 버전은 직접 고치지 못하고 변경
 * 요청으로만 바뀐다. 딸린 줄(요구의 수용 기준 줄)에는 줄 ID가 있다 — 순서를 바꾸거나 표시 번호를 다시 매겨도 그대로이고, 지운 줄의 ID는 다른 줄에 다시 쓰지
 * 않는다.
 */
@Service
public class RecordService implements RecordAccess, RecordReads, RecordWrites {

  /** 요구의 딸린 줄(수용 기준 · 업무 규칙) — 요구 목록의 찾은 곳 계산에만 */
  private static final String LINES = "aci_lines";

  /** 기능 영역(요구사항 문서) — 번호는 서버가 매기고, 상태 승인은 사람 승인으로만 */
  private static final String AREA = KindInput.AREA;

  /** 요구가 든 기능 영역의 칸 */
  private static final String GROUP = "req.group";

  private static final String AREA_NO = KindInput.AREA_NO;
  private static final String AREA_STATUS = KindInput.AREA_STATUS;

  /** 기능 영역 목록의 쓰임 — 보이는 상태의 집합 */
  private static final Map<String, Set<String>> AREA_USES =
      Map.of(
          "select", Set.of("후보", "승인"),
          "review-document", Set.of("후보", "승인"),
          "approved-document", Set.of("승인"));

  private final RecordMapper mapper;
  private final KindRegistry kinds;
  private final VersionFollowers followers;
  private final AuthorizationPort permissions;
  private final WriteTemplate writes;
  private final DbScope scope;
  private final Clock clock;
  private final AssignmentReader assignments;
  private final RecordVisibility visibility;
  private final RecordViews recordViews;
  private final RecordQueryService queries;
  private final KindInput input;
  private final KindRules rules;
  private final VersionWriter versions;

  RecordService(
      RecordMapper mapper,
      KindRegistry kinds,
      VersionFollowers followers,
      AuthorizationPort permissions,
      WriteTemplate writes,
      DbScope scope,
      Clock clock,
      AssignmentReader assignments,
      RecordVisibility visibility,
      RecordViews recordViews,
      RecordQueryService queries,
      KindInput input,
      KindRules rules,
      VersionWriter versions) {
    this.mapper = mapper;
    this.kinds = kinds;
    this.followers = followers;
    this.permissions = permissions;
    this.writes = writes;
    this.scope = scope;
    this.clock = clock;
    this.assignments = assignments;
    this.visibility = visibility;
    this.recordViews = recordViews;
    this.queries = queries;
    this.input = input;
    this.rules = rules;
    this.versions = versions;
  }

  // ---------------------------------------------------------------- 쓰기

  @Transactional
  public Saved create(CurrentAccount current, UUID projectId, RecordCreate request) {
    return create(current, projectId, request, null);
  }

  @Override
  @Transactional
  public Saved create(
      CurrentAccount current,
      UUID projectId,
      RecordCreate request,
      RequestLedgerPort.@Nullable Key requestKey) {
    return writeOne(current, new NewRecord(projectId, request), requestKey);
  }

  // ---------------------------------------------------------------- 여러 기록 한 처리

  /** 쓰기 한 건 — 새 기록 만들기나 있는 기록 고치기 */
  public sealed interface RecordWrite permits NewRecord, EditRecord {}

  /**
   * 새 기록 만들기.
   *
   * @param projectId 프로젝트
   * @param request 만들 기록
   */
  public record NewRecord(UUID projectId, RecordCreate request) implements RecordWrite {}

  /**
   * 있는 기록 고치기 — 값 묶음을 통째로 보내거나(request.fieldValues), 「칸 경로 → 새 값」만 보낸다(changes). 둘 다 보내면 받지 않는다.
   *
   * @param recordId 기록
   * @param request 기준 버전 · 제목 · 값 묶음 · 설명 · Git 링크
   * @param changes 칸 경로 변경(없으면 null)
   * @param projectId 이 프로젝트의 기록이어야 한다(여러 기록 한 처리 — 다르면 없는 것으로 답한다, 없으면 null)
   */
  public record EditRecord(
      UUID recordId,
      RecordUpdate request,
      @Nullable List<FieldChanges.Change> changes,
      @Nullable UUID projectId)
      implements RecordWrite {

    public EditRecord(
        UUID recordId, RecordUpdate request, @Nullable List<FieldChanges.Change> changes) {
      this(recordId, request, changes, null);
    }
  }

  /**
   * 여러 기록을 한 처리로 쓴다 — 건마다 같은 판정 · 버전 확인 · 검증 · 감사. 한 건이라도 거부되면 그 건의 순번을 경로 앞에 붙인 오류로 전부 되돌린다(전부 아니면
   * 없음). 건마다 결과를 내는 모드는 지금 릴리스에 없다.
   */
  @Transactional
  public List<Saved> writeAll(CurrentAccount current, List<RecordWrite> writes) {
    List<Integer> numbers = new ArrayList<>();
    for (int i = 0; i < writes.size(); i++) {
      numbers.add(i);
    }
    return writeAll(current, writes, numbers);
  }

  /** 여러 기록 한 처리 — 건마다 요청 안의 순번(numbers)으로 오류 경로를 단다 */
  @Transactional
  public List<Saved> writeAll(
      CurrentAccount current, List<RecordWrite> writes, List<Integer> numbers) {
    List<Saved> saved = new ArrayList<>();
    for (int i = 0; i < writes.size(); i++) {
      try {
        saved.add(writeOne(current, writes.get(i), null));
      } catch (MlaaException e) {
        throw atItem(numbers.get(i), e);
      }
    }
    return saved;
  }

  /** 지금 판이 승인본인 기록인가(고치기 건의 대상 — 승인본은 변경 요청으로만 바뀐다) */
  @Transactional(readOnly = true)
  public boolean approvedNow(CurrentAccount current, UUID recordId) {
    scope.organization(current.organizationId());
    RecordRow row = mapper.record(recordId, null);
    if (row == null) {
      return false;
    }
    Integer approved = row.approvedVersion();
    return approved != null && approved == row.latestVersion();
  }

  /**
   * 그 건의 쓰기 행위 — 만들기는 종류 정의의 규칙(그 프로젝트에 규칙이 있으면 그것), 고치기는 그 기록 종류의 규칙. 알 수 없으면 null(건을 쓸 때 거부된다).
   */
  @Transactional(readOnly = true)
  public @Nullable String writeAction(CurrentAccount current, UUID projectId, RecordWrite write) {
    scope.organization(current.organizationId());
    return switch (write) {
      case NewRecord created -> {
        KindRule rule = mapper.kindRule(projectId, created.request().kind());
        KindDefinition definition = kinds.find(created.request().kind());
        KindDefinition.Rule defaults = definition == null ? null : definition.rule();
        yield rule != null ? rule.action() : defaults == null ? null : defaults.action();
      }
      case EditRecord edited -> {
        RecordRow row = mapper.record(edited.recordId(), null);
        KindRule rule = row == null ? null : mapper.kindRule(row.projectId(), row.kind());
        yield rule == null ? null : rule.action();
      }
    };
  }

  /** 그 종류 정의에서 다른 기록을 가리키는 칸의 키(모르는 종류면 빈 목록) */
  public List<String> referenceFields(String kind) {
    KindDefinition definition = kinds.find(kind);
    return definition == null
        ? List.of()
        : definition.fields().stream()
            .filter(field -> field.refKind() != null)
            .map(KindDefinition.Field::key)
            .toList();
  }

  /** 건의 오류를 「/items/순번/…」 경로로 옮긴다 */
  public static MlaaException atItem(int index, MlaaException e) {
    String at = "/items/" + index;
    MlaaException moved;
    if (e.errors().isEmpty()) {
      String detail = e.detail();
      moved =
          MlaaException.field(e.errorCode(), at, detail == null ? e.errorCode().title() : detail);
    } else {
      MlaaException.FieldIssue first = e.errors().getFirst();
      moved = MlaaException.field(e.errorCode(), at + first.field(), first.message());
    }
    return e.isAudited() ? moved.audited() : moved;
  }

  /** 쓰기 한 건 — 한 건짜리 만들기 · 고치기도 이 길을 지난다 */
  private Saved writeOne(
      CurrentAccount current, RecordWrite write, RequestLedgerPort.@Nullable Key requestKey) {
    return switch (write) {
      case NewRecord created ->
          createOne(current, created.projectId(), created.request(), requestKey);
      case EditRecord edited ->
          updateOne(
              current,
              edited.recordId(),
              edited.request(),
              edited.changes(),
              edited.projectId(),
              requestKey);
    };
  }

  private Saved createOne(
      CurrentAccount current,
      UUID projectId,
      RecordCreate request,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    visibility.requireVisible(current, projectId);
    KindDefinition definition = kinds.find(request.kind());
    KindRule rule = definition == null ? null : kindRule(current, projectId, definition);
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    return writes.execute(
        // 새 기록은 아직 커밋되지 않았으므로 대상으로 넘기지 않는다(거부 감사는 프로젝트를 대상으로 남긴다).
        new WriteCommand(current, projectId, rule.action(), null, requestKey),
        new CreateStep(
            mapper, input, rules, versions, clock, current, projectId, request, definition, rule));
  }

  @Transactional
  public Saved update(CurrentAccount current, UUID recordId, RecordUpdate request) {
    return update(current, recordId, request, null);
  }

  @Override
  @Transactional
  public Saved update(
      CurrentAccount current,
      UUID recordId,
      RecordUpdate request,
      RequestLedgerPort.@Nullable Key requestKey) {
    return writeOne(current, new EditRecord(recordId, request, null), requestKey);
  }

  private Saved updateOne(
      CurrentAccount current,
      UUID recordId,
      RecordUpdate request,
      @Nullable List<FieldChanges.Change> changes,
      @Nullable UUID expectedProject,
      RequestLedgerPort.@Nullable Key requestKey) {
    if (changes != null && request.fieldValues() != null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/field_values", "값 묶음과 칸 경로 변경을 함께 보낼 수 없습니다");
    }
    scope.organization(current.organizationId());
    RecordRow row = visibility.visible(current, recordId, null);
    if (expectedProject != null && !expectedProject.equals(row.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    KindChecks.Judged judged = rules.judgedAs(row, request, changes);
    String action = judged == null ? rule.action() : judged.actionId();
    return writes.execute(
        new WriteCommand(current, row.projectId(), action, recordId, requestKey),
        new EditStep(
            mapper,
            visibility,
            recordViews,
            input,
            rules,
            versions,
            permissions,
            current,
            row,
            request,
            changes,
            definition,
            rule,
            judged,
            action));
  }

  // ---------------------------------------------------------------- 지우기 · 복원

  /**
   * 지우기 — 승인된 적이 없는 기록은 버전을 더하지 않고 휴지통으로 옮기고(옮긴 때 · 옮긴 계정), 승인된 적이 있는 기록은 상태 「폐기」의 새 버전을 만든다(범위에서
   * 빼기). 지금 승인본이면 변경 요청으로만 한다. 공통 기능 영역은 지우지 못한다.
   */
  @Override
  @Transactional
  public Moved delete(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    RecordRow row = visibility.visible(current, recordId, null);
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    return writes.execute(
        new WriteCommand(current, row.projectId(), rule.action(), recordId, requestKey),
        new DeleteStep(
            mapper,
            visibility,
            recordViews,
            rules,
            versions,
            current,
            row,
            baseVersion,
            definition));
  }

  /**
   * 복원 — 휴지통의 기록은 버전을 더하지 않고 꺼내고(영구 삭제 전일 때만), 범위에서 뺀(폐기) 기록은 폐기 앞 상태로 되돌린 새 버전을 만든다. 지금 승인본이면 변경
   * 요청으로만 한다. 가리키던 기록이 휴지통에 있으면 그것을 먼저 복원해야 한다.
   */
  @Override
  @Transactional
  public Moved restore(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    RecordRow row = visibility.visible(current, recordId, null);
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    return writes.execute(
        new WriteCommand(current, row.projectId(), rule.action(), recordId, requestKey),
        new RestoreStep(
            mapper,
            visibility,
            recordViews,
            rules,
            versions,
            current,
            row,
            baseVersion,
            definition));
  }

  /**
   * 이 판으로 되돌리기 — 지난 버전 하나의 내용(제목 · 본문 · 저장소 주소 · 칸 값 · 딸린 줄)으로 새 버전을 쌓는다. 사이의 버전은 그대로 두고, 감사에 되돌린
   * 버전을 남긴다. 휴지통에서 꺼내기 · 폐기 복원은 복원이 한다. 옛 내용은 지금 종류 정의와 가리키는 기록 검사를 다시 지난다 — 딸린 줄은 그 버전의 줄 ID 그대로라
   * 걷어냈던 줄이 같은 번호로 돌아온다.
   */
  @Override
  @Transactional
  public Saved revert(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      int toVersion,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    RecordRow row = visibility.visible(current, recordId, null);
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    // 없는 버전은 없는 것으로 답한다(404)
    RecordRow target = visibility.visible(current, recordId, toVersion);
    Map<String, Object> old = new LinkedHashMap<>(recordViews.view(target, true).fieldValues());
    // 다른 행위로 판정하는 칸이 달라지면 그 행위의 권한도 함께 본다 — 쓰기 권한은 늘 본다
    KindChecks.Judged judged =
        rules.judgedAs(row, new RecordUpdate(baseVersion, target.title(), old), null);
    return writes.execute(
        new WriteCommand(current, row.projectId(), rule.action(), recordId, requestKey),
        new RevertStep(
            mapper,
            visibility,
            recordViews,
            rules,
            versions,
            permissions,
            current,
            row,
            target,
            old,
            baseVersion,
            toVersion,
            definition,
            judged));
  }

  // ---------------------------------------------------------------- 다른 모듈이 쓰는 면

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public int referrerCount(UUID recordId, UUID projectId, String fromKind) {
    return mapper.countReferrersOfKind(recordId, projectId, null, fromKind);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void lock(UUID recordId) {
    mapper.lineSeqForUpdate(recordId);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void approved(UUID organizationId, UUID recordId, int version) {
    followers.created(organizationId, recordId, version);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void validate(
      UUID projectId, String kind, @Nullable String title, Map<String, Object> values) {
    KindDefinition definition = kinds.find(kind);
    if (definition == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "쓰지 않는 기록 종류입니다");
    }
    KindInput.title(title);
    KindValidator.Validated validated = KindValidator.validate(definition, values);
    rules.requireRefs(projectId, definition, validated);
    rules.requireKindChecks(null, projectId, null, definition, validated);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public int writeFromChangeRequest(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      @Nullable String title,
      Map<String, Object> values,
      UUID changeRequestId) {
    mapper.lineSeqForUpdate(recordId);
    RecordRow latest = mapper.record(recordId, null);
    KindDefinition definition = latest == null ? null : kinds.find(latest.kind());
    if (latest == null || definition == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (latest.latestVersion() != baseVersion) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
    int version = latest.latestVersion() + 1;
    rules.beforeValues(definition, latest.projectId(), recordId, values);
    KindValidator.Validated validated = KindValidator.validate(definition, values);
    rules.requireRefs(latest.projectId(), definition, validated);
    // 승인된 변경 요청의 반영 — 「누가 고르나」 규칙은 승인이 이미 판단했으므로 값 검사만 한다
    rules.requireKindChecks(null, latest.projectId(), recordId, definition, validated);
    // 변경 요청이 바꾸지 않는 버전 칸(설명 · Git 링크)은 앞 버전 그대로
    versions.write(
        current,
        latest.projectId(),
        recordId,
        version,
        KindInput.title(title),
        definition,
        validated,
        changeRequestId,
        latest.description(),
        latest.gitLink());
    return version;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public UUID createCommonArea(CurrentAccount current, UUID projectId) {
    KindDefinition definition = kinds.find(AREA);
    KindRule rule = mapper.kindRule(projectId, AREA);
    Integer number = mapper.takeNumber(projectId, AREA);
    if (definition == null || rule == null || number == null) {
      throw new IllegalStateException("기능 영역 종류 규칙이 없다");
    }
    String no = rule.prefix() + String.format("%0" + Math.max(rule.digits(), 1) + "d", number);
    UUID id = Ids.next();
    mapper.insertRecord(id, current.organizationId(), AREA, projectId, no);
    Map<String, Object> values = new LinkedHashMap<>();
    values.put(AREA_NO, no);
    values.put(AREA_STATUS, "후보");
    versions.write(
        current,
        projectId,
        id,
        1,
        "공통",
        definition,
        KindValidator.validate(definition, values),
        null,
        null,
        null);
    return id;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void prepareProject(CurrentAccount current, UUID projectId) {
    for (KindDefinition definition : kinds.all()) {
      KindDefinition.Rule rule = definition.rule();
      if (rule != null) {
        insertRule(current.organizationId(), projectId, definition.kind(), rule);
      }
    }
  }

  /** 종류 규칙 한 줄과 번호 발급 줄을 넣는다 — 이미 있으면 그대로 */
  private void insertRule(
      UUID organizationId, UUID projectId, String kind, KindDefinition.Rule rule) {
    mapper.insertKindRule(
        projectId,
        organizationId,
        kind,
        rule.prefix(),
        rule.digits(),
        rule.approvable(),
        rule.action());
    mapper.insertCounter(projectId, organizationId, kind);
  }

  /**
   * 그 프로젝트의 종류 규칙 — 프로젝트를 만든 뒤 더한 종류면 첫 기록을 쓰는 이 처리에서 종류 정의의 규칙으로 채운다(같은 트랜잭션 — 쓰기가 거부되면 함께 되돌려진다).
   */
  private @Nullable KindRule kindRule(
      CurrentAccount current, UUID projectId, KindDefinition definition) {
    KindRule rule = mapper.kindRule(projectId, definition.kind());
    KindDefinition.Rule defaults = definition.rule();
    if (rule == null && defaults != null) {
      insertRule(current.organizationId(), projectId, definition.kind(), defaults);
      rule = mapper.kindRule(projectId, definition.kind());
    }
    return rule;
  }

  // ---------------------------------------------------------------- 읽기

  /** 기능 영역 목록(평면) — 쓰임별 보이는 상태 집합, 공통 표지, 직접 속한 요구 수 */
  @Override
  @Transactional(readOnly = true)
  public AreaPage areas(
      CurrentAccount current, UUID projectId, boolean includeDiscarded, @Nullable String use) {
    scope.organization(current.organizationId());
    visibility.requireVisible(current, projectId);
    Set<String> shown = use == null ? null : AREA_USES.get(use);
    if (use != null && shown == null) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/use", "목록 조건의 값이 맞지 않습니다");
    }
    UUID common = mapper.commonArea(projectId);
    Map<String, Integer> counts = new LinkedHashMap<>();
    for (String line : mapper.requirementCounts(projectId)) {
      int cut = line.lastIndexOf(':');
      counts.put(line.substring(0, cut), Integer.valueOf(line.substring(cut + 1)));
    }
    List<RecordRow> rows = mapper.areas(projectId);
    Map<UUID, AssignmentReader.Current> assigned =
        assignments.current(rows.stream().map(RecordRow::id).toList());
    List<AreaItem> items = new ArrayList<>();
    for (RecordRow row : rows) {
      RecordView view = recordViews.view(row, false);
      Object status = view.fieldValues().get(AREA_STATUS);
      boolean approvedHere =
          row.approvedVersion() != null && row.approvedVersion() == row.version();
      String display =
          "폐기".equals(status) || "보류".equals(status)
              ? String.valueOf(status)
              : approvedHere || "승인".equals(status) ? "승인" : "후보";
      if (shown != null ? !shown.contains(display) : !includeDiscarded && display.equals("폐기")) {
        continue;
      }
      String state = display.equals("폐기") ? "폐기" : approvedHere ? "승인" : "초안";
      items.add(
          new AreaItem(
              row.id(),
              row.no(),
              row.title(),
              row.version(),
              state,
              row.approvedVersion(),
              view.fieldValues(),
              display,
              row.id().equals(common),
              counts.getOrDefault(row.id().toString(), 0),
              assigned.containsKey(row.id()) ? assigned.get(row.id()).memberId() : null));
    }
    return new AreaPage(items, items.size(), 1, Math.max(items.size(), 1));
  }

  @Override
  @Transactional(readOnly = true)
  public RequirementPage requirements(
      CurrentAccount current,
      UUID projectId,
      @Nullable String classification,
      @Nullable String areaId,
      @Nullable String release,
      @Nullable String moscow,
      @Nullable String state,
      boolean includeDiscarded,
      @Nullable String only,
      @Nullable String include,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size) {
    return requirements(
        current,
        projectId,
        classification,
        areaId,
        release,
        moscow,
        state,
        includeDiscarded,
        only,
        include,
        search,
        sort,
        page,
        size,
        List.of(),
        null);
  }

  /**
   * 요구 목록 — 계산 값(우선순위) · 직접 담당 · 보이는 담당(물려받음) · 지금 상위 · 찾은 곳을 함께 낸다. 계산하지 못한 값은 빔(0 · 아니오로 채우지 않음).
   */
  @Transactional(readOnly = true)
  public RequirementPage requirements(
      CurrentAccount current,
      UUID projectId,
      @Nullable String classification,
      @Nullable String areaId,
      @Nullable String release,
      @Nullable String moscow,
      @Nullable String state,
      boolean includeDiscarded,
      @Nullable String only,
      @Nullable String include,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size,
      List<String> qualityAreas,
      @Nullable UUID parentId) {
    scope.organization(current.organizationId());
    visibility.requireVisible(current, projectId);
    choice(classification, Set.of("기능", "비기능", "미정"));
    releaseChoice(release);
    choice(moscow, Set.of("필수", "권장", "선택", "제외"));
    choice(state, Set.of("초안", "승인", "폐기"));
    choice(include, Set.of("lines"));
    choice(only, Set.of("검증 방법 없음", "시험 케이스 없음", "받은 설계 없음"));
    for (String code : qualityAreas) {
      choice(code, Set.of("데이터", "보안", "성능"));
    }
    UUID area = null;
    if (areaId != null) {
      try {
        area = UUID.fromString(areaId);
      } catch (IllegalArgumentException e) {
        throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/area_id", "기능 영역 ID의 꼴이 맞지 않습니다");
      }
    }
    if (page < 1
        || !Set.of(25, 50, 100).contains(size)
        || (search != null && search.length() > 200)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    List<RequirementQuery.Order> orders = new ArrayList<>();
    for (String value : (sort == null || sort.isBlank() ? "no" : sort).split(",", -1)) {
      boolean descending = value.startsWith("-");
      String field = descending ? value.substring(1) : value;
      choice(
          field,
          Set.of(
              "no",
              "title",
              "version",
              "state",
              "req.class",
              "req.group",
              "req.status",
              "req.order",
              "record_version_at"));
      orders.add(new RequirementQuery.Order(field, descending));
    }
    List<String> areas = List.copyOf(new LinkedHashSet<>(qualityAreas));
    RequirementQuery query =
        new RequirementQuery(
            classification,
            release,
            moscow,
            state,
            includeDiscarded,
            only,
            search,
            orders,
            areas,
            parentId,
            area);
    List<RecordRow> rows = mapper.requirements(projectId, query, size, (long) (page - 1) * size);
    List<RequirementItem> items = requirementItems(rows, "lines".equals(include), search);
    Map<String, Integer> gaps = new LinkedHashMap<>();
    for (String gap : List.of("검증 방법 없음", "시험 케이스 없음", "받은 설계 없음")) {
      RequirementQuery condition =
          new RequirementQuery(
              classification,
              release,
              moscow,
              state,
              includeDiscarded,
              gap,
              search,
              orders,
              areas,
              parentId,
              area);
      gaps.put(gap, mapper.countRequirements(projectId, condition));
    }
    return new RequirementPage(items, mapper.countRequirements(projectId, query), page, size, gaps);
  }

  /** 요구 줄에 계산 값 · 담당 · 상위 · 찾은 곳을 붙인다 — 한 쪽의 줄을 모아 한 번씩 읽는다 */
  private List<RequirementItem> requirementItems(
      List<RecordRow> rows, boolean withLines, @Nullable String search) {
    List<UUID> ids = rows.stream().map(RecordRow::id).toList();
    Map<UUID, RequirementExtra> extras = new LinkedHashMap<>();
    if (!ids.isEmpty()) {
      mapper.requirementExtras(ids).forEach(extra -> extras.put(extra.id(), extra));
    }
    String needle = search == null || search.isBlank() ? null : search.toLowerCase(Locale.ROOT);
    // 줄 · 줄 수는 쪽의 줄을 모아 줄 표마다 한 번씩 읽는다(찾기의 찾은 곳도 같은 줄로)
    Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> loaded =
        withLines || needle != null ? recordViews.lineSets(rows) : Map.of();
    Map<RecordVersionKey, Map<String, Integer>> counts =
        withLines || needle != null ? RecordViews.sizes(loaded) : recordViews.lineCounts(rows);
    Map<RecordVersionKey, Map<String, Object>> heads = recordViews.headValues(rows);
    List<RecordView> views =
        rows.stream()
            .map(row ->
                requirementView(
                    row,
                    recordViews.view(
                        row,
                        withLines,
                        counts.getOrDefault(RecordViews.key(row), Map.of()),
                        withLines ? loaded.getOrDefault(RecordViews.key(row), Map.of()) : null,
                        heads)))
            .toList();
    Set<UUID> assigned = new LinkedHashSet<>(ids);
    for (RecordView view : views) {
      if (view.fieldValues().get(GROUP) instanceof String area) {
        assigned.add(UUID.fromString(area));
      }
    }
    Map<UUID, AssignmentReader.Current> current = assignments.current(assigned);
    List<RequirementItem> items = new ArrayList<>();
    for (int i = 0; i < rows.size(); i++) {
      RecordRow row = rows.get(i);
      RecordView view = views.get(i);
      RequirementExtra extra = extras.get(row.id());
      Map<String, Object> derived = new LinkedHashMap<>();
      if (extra != null && extra.moscow() != null) {
        derived.put("req.moscow", extra.moscow());
      }
      AssignmentReader.Current direct = current.get(row.id());
      AssignmentReader.Current area =
          view.fieldValues().get(GROUP) instanceof String areaId
              ? current.get(UUID.fromString(areaId))
              : null;
      AssignmentReader.Shown shown = AssignmentReader.shown(direct, area);
      items.add(
          new RequirementItem(
              view.id(),
              view.kind(),
              view.no(),
              view.title(),
              view.version(),
              view.approvedVersion(),
              view.state(),
              view.fieldValues(),
              view.at(),
              view.accountId(),
              view.lineCounts(),
              view.description(),
              view.gitLink(),
              derived,
              direct == null ? null : direct.memberId(),
              shown == null
                  ? null
                  : new ShownAssignee(shown.memberId(), shown.sourceRecordId(), shown.inherited()),
              extra == null ? null : extra.parentId(),
              needle == null
                  ? null
                  : matches(
                      row,
                      loaded
                          .getOrDefault(RecordViews.key(row), Map.of())
                          .getOrDefault(LINES, List.of()),
                      needle)));
    }
    return items;
  }

  /** 찾기로 일치한 곳 — 제목 · 설명 · 줄 본문(줄이면 줄 ID). 대소문자는 가리지 않는다 */
  private static List<Match> matches(
      RecordRow row, List<Map<String, Object>> lines, String needle) {
    List<Match> found = new ArrayList<>();
    if (contains(row.title(), needle)) {
      found.add(new Match("title", null));
    }
    if (contains(row.description(), needle)) {
      found.add(new Match("description", null));
    }
    for (Map<String, Object> line : lines) {
      if (line.get("aci.text") instanceof String text
          && contains(text, needle)
          && line.get(KindValidator.LINE_ID) instanceof Integer lineId) {
        found.add(new Match("aci.text", lineId));
      }
    }
    return found;
  }

  private static boolean contains(@Nullable String text, String needle) {
    return text != null && text.toLowerCase(Locale.ROOT).contains(needle);
  }

  /** 릴리스 조건은 1부터의 순번이거나 비운 줄을 뜻하는 '미정'이다. */
  private static void releaseChoice(@Nullable String value) {
    if (value != null && !value.matches("[1-9][0-9]{0,8}|미정")) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
  }

  private static void choice(@Nullable String value, Set<String> allowed) {
    if (value != null && !allowed.contains(value)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
  }

  private static RecordView requirementView(RecordRow row, RecordView item) {
    String state =
        "폐기".equals(item.fieldValues().get("req.status"))
            ? "폐기"
            : row.approvedVersion() != null && row.approvedVersion() == row.version() ? "승인" : "초안";
    return new RecordView(
        item.id(),
        item.kind(),
        item.no(),
        item.title(),
        item.version(),
        item.approvedVersion(),
        state,
        item.fieldValues(),
        item.at(),
        item.accountId(),
        item.lineCounts(),
        item.description(),
        item.gitLink(),
        item.trashedAt(),
        item.trashedById());
  }

  // ---------------------------------------------------------------- 종류 무관 읽기(읽기 입구에 넘김)

  @Transactional(readOnly = true)
  public RecordView get(CurrentAccount current, UUID recordId) {
    return queries.get(current, recordId);
  }

  @Override
  @Transactional(readOnly = true)
  public RecordView get(CurrentAccount current, UUID recordId, @Nullable Integer version) {
    return queries.get(current, recordId, version);
  }

  @Override
  @Transactional(readOnly = true)
  public Comparison compare(CurrentAccount current, UUID recordId, int fromVersion, int toVersion) {
    return queries.compare(current, recordId, fromVersion, toVersion);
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
    return queries.list(
        current,
        projectId,
        kind,
        withLines,
        trash,
        unsupported,
        search,
        filter,
        sort,
        group,
        page,
        size);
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
    return queries.versions(
        current, recordId, versionRecordId, search, filter, sort, group, page, size);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public @Nullable Snapshot find(UUID recordId, @Nullable Integer version) {
    return queries.find(recordId, version);
  }

  @Override
  public @Nullable HeadTable headTable(String kind) {
    return queries.headTable(kind);
  }

  @Override
  public @Nullable KindTraits kindTraits(String kind) {
    return queries.kindTraits(kind);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public List<LastChange> lastChanges(
      UUID projectId, @Nullable String kind, @Nullable OffsetDateTime after, int limit) {
    return queries.lastChanges(projectId, kind, after, limit);
  }
}
