package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.api.FieldChanges;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.api.RecordWrites;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.domain.RecordVersionKey;
import dev.mlaa.foundation.records.domain.ReferrerRow;
import dev.mlaa.foundation.records.domain.RequirementExtra;
import dev.mlaa.foundation.records.domain.RequirementQuery;
import dev.mlaa.foundation.records.dto.RecordDtos.AreaItem;
import dev.mlaa.foundation.records.dto.RecordDtos.AreaPage;
import dev.mlaa.foundation.records.dto.RecordDtos.Comparison;
import dev.mlaa.foundation.records.dto.RecordDtos.LineKey;
import dev.mlaa.foundation.records.dto.RecordDtos.Match;
import dev.mlaa.foundation.records.dto.RecordDtos.Moved;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.dto.RecordDtos.Referrer;
import dev.mlaa.foundation.records.dto.RecordDtos.ReferrerPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RequirementItem;
import dev.mlaa.foundation.records.dto.RecordDtos.RequirementPage;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.dto.RecordDtos.ShownAssignee;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionItem;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.foundation.records.spi.FieldReferences;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.foundation.records.spi.VersionFollowers;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PrincipalKind;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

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
  private static final String AREA = "요구사항 문서";

  /** 요구 — 적용 분야(코드 여럿)와 드라이버 지정(사람이 고르는 독립 값) */
  private static final String REQUIREMENT = "요구";

  /**
   * 휴지통 넣기가 가리키는 기록을 세어 막는 짝 — 대상 종류 → 가리키는 종류(칸 · 수동 링크 모두). 휴지통 넣기의 지킴과 꺼내기의 링크 검사가 이 표 하나를 읽는다 —
   * 이 짝만 「먼저 잇고 뒤에 대상을 휴지통에 넣는」 차례로도 생기지 않는 상태라 꺼낼 때 막는다
   */
  private static final Map<String, String> TRASH_GUARDS = Map.of(AREA, REQUIREMENT);

  private static final String QUALITY_AREAS = "rqa.area";

  /** 요구가 든 기능 영역의 칸 */
  private static final String GROUP = "req.group";

  private static final String DRIVER = "req.driver";

  private static final String AREA_NO = "rg.no";
  private static final String AREA_STATUS = "rg.status";

  /** 기능 영역 목록의 쓰임 — 보이는 상태의 집합 */
  private static final Map<String, Set<String>> AREA_USES =
      Map.of(
          "select", Set.of("후보", "승인"),
          "review-document", Set.of("후보", "승인"),
          "approved-document", Set.of("승인"));

  /** Git 링크는 웹 주소만(DB 검사와 같은 식) */
  private static final Pattern GIT_LINK = Pattern.compile("^https?://.*", Pattern.DOTALL);

  /** 기록 목록에서 정렬할 수 있는 열 */
  private static final Set<String> RECORD_SORT =
      Set.of("no", "title", "version", "kind", "trashed_at");

  /** 버전 목록에서 정렬할 수 있는 열 */
  private static final Set<String> VERSION_SORT = Set.of("ver", "record_version_at", "origin");

  private static final Duration CLIENT_ID_SKEW = Duration.ofDays(1);

  private final RecordMapper mapper;
  private final KindRegistry kinds;
  private final FieldReferences references;
  private final VersionFollowers followers;
  private final AuthorizationPort permissions;
  private final WriteTemplate writes;
  private final DbScope scope;
  private final Clock clock;
  private final AuditLog audit;
  private final AssignmentReader assignments;
  private final LineStores lineStores;
  private final HeadStores headStores;
  private final Map<String, KindChecks> checks = new LinkedHashMap<>();
  private final JsonMapper json = JsonMapper.builder().build();

  RecordService(
      RecordMapper mapper,
      KindRegistry kinds,
      FieldReferences references,
      VersionFollowers followers,
      AuthorizationPort permissions,
      WriteTemplate writes,
      DbScope scope,
      Clock clock,
      AuditLog audit,
      AssignmentReader assignments,
      LineStores lineStores,
      HeadStores headStores,
      List<KindChecks> checks) {
    checks.forEach(check -> this.checks.put(check.kind(), check));
    this.mapper = mapper;
    this.kinds = kinds;
    this.references = references;
    this.followers = followers;
    this.permissions = permissions;
    this.writes = writes;
    this.scope = scope;
    this.clock = clock;
    this.audit = audit;
    this.assignments = assignments;
    this.lineStores = lineStores;
    this.headStores = headStores;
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
    requireVisible(current, projectId);
    KindDefinition definition = kinds.find(request.kind());
    KindRule rule = definition == null ? null : kindRule(current, projectId, definition);
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    return writes.execute(
        // 새 기록은 아직 커밋되지 않았으므로 대상으로 넘기지 않는다(거부 감사는 프로젝트를 대상으로 남긴다).
        new WriteCommand(current, projectId, rule.action(), null, requestKey),
        new WriteStep<Saved>() {
          private String checkedTitle;
          private KindValidator.Validated checkedValues;
          private UUID id;

          private @Nullable Map<String, Object> areaValues;

          @Override
          public void validate() {
            checkedTitle = title(request.title());
            Map<String, Object> given = request.fieldValues();
            if (request.kind().equals(REQUIREMENT)) {
              // 분야 생략 = 없음(빈 목록), 드라이버 생략 = 아니오
              given = requirementInput(definition, request.fieldValues());
              if (hasField(definition, DRIVER)) {
                given.putIfAbsent(DRIVER, false);
              }
            }
            if (request.kind().equals(AREA)) {
              // 번호는 서버가 매긴다 — 검증은 자리 값으로 하고 저장 직전에 기록 번호로 바꾼다
              areaValues = areaInput(request.fieldValues(), true);
              areaValues.put(AREA_NO, "-");
              given = areaValues;
            }
            given = withInitial(definition, given);
            checkedValues = KindValidator.validate(definition, given);
            requireRefs(projectId, definition, checkedValues);
            requireKindChecks(current, projectId, null, definition, checkedValues);
            id = newId(request.id());
          }

          @Override
          public void checkVersion() {
            // 새 기록에는 비교할 앞 버전이 없다.
          }

          @Override
          public Saved apply() {
            Integer number = mapper.takeNumber(projectId, request.kind());
            if (number == null) {
              throw new IllegalStateException("번호 발급 줄이 없다 — " + request.kind());
            }
            String no =
                rule.prefix() + String.format("%0" + Math.max(rule.digits(), 1) + "d", number);
            if (areaValues != null) {
              areaValues.put(AREA_NO, no);
              checkedValues = KindValidator.validate(definition, areaValues);
            }
            try {
              mapper.insertRecord(id, current.organizationId(), request.kind(), projectId, no);
            } catch (DuplicateKeyException e) {
              throw new MlaaException(ErrorCode.ID_UNAVAILABLE);
            }
            List<LineKey> keys =
                writeVersion(
                    current,
                    projectId,
                    id,
                    1,
                    checkedTitle,
                    definition,
                    checkedValues,
                    null,
                    blankToNull(request.description()),
                    null);
            return new Saved(id, 1, keys);
          }

          @Override
          public UUID targetId(Saved result) {
            return result.id();
          }

          @Override
          public Integer newVersion(Saved result) {
            return result.version();
          }

          @Override
          public Class<Saved> resultType() {
            return Saved.class;
          }
        });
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
    RecordRow row = visible(current, recordId, null);
    if (expectedProject != null && !expectedProject.equals(row.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    KindChecks.Judged judged = judgedAs(row, request, changes);
    String action = judged == null ? rule.action() : judged.actionId();
    return writes.execute(
        new WriteCommand(current, row.projectId(), action, recordId, requestKey),
        new WriteStep<Saved>() {
          private RecordRow latest = row;
          private String checkedTitle;
          private KindValidator.Validated checkedValues;
          private @Nullable String checkedDescription;
          private @Nullable String checkedGitLink;

          @Override
          public void validate() {
            String givenTitle = request.title() == null ? latest.title() : request.title();
            Map<String, Object> given =
                request.fieldValues() == null
                    ? view(latest, true).fieldValues()
                    : request.fieldValues();
            if (changes != null) {
              // 칸 경로 변경 — 잠근 지금 값에 얹는다(변경 요청과 같은 꼴)
              FieldChanges.Applied applied =
                  FieldChanges.apply(givenTitle, given, FieldChanges.keyed(changes));
              givenTitle = applied.title();
              given = applied.values();
            }
            checkedTitle = title(givenTitle);
            if (latest.kind().equals(REQUIREMENT) && request.fieldValues() != null) {
              given = requirementInput(definition, request.fieldValues());
              // 드라이버 지정 생략 = 앞 버전 값 그대로 — 앞 버전에도 없으면 없는 채(미확인을 아니오로 바꾸지 않는다)
              if (hasField(definition, DRIVER) && !given.containsKey(DRIVER)) {
                Object kept = view(latest, false).fieldValues().get(DRIVER);
                if (kept != null) {
                  given.put(DRIVER, kept);
                }
              }
            }
            if (latest.kind().equals(AREA) && request.fieldValues() != null) {
              Map<String, Object> area = areaInput(request.fieldValues(), false);
              area.put(AREA_NO, view(latest, false).fieldValues().get(AREA_NO));
              given = area;
            }
            requireCommonKept(recordId, latest.kind(), given);
            checkedValues = KindValidator.validate(definition, given);
            requireRefs(latest.projectId(), definition, checkedValues);
            requireKindChecks(current, latest.projectId(), recordId, definition, checkedValues);
            // 생략 = 그대로, null = 비움
            checkedDescription =
                optionalText(request.description(), latest.description(), "/description", 20000);
            checkedGitLink = optionalText(request.gitLink(), latest.gitLink(), "/git_link", 2048);
            if (checkedGitLink != null && !GIT_LINK.matcher(checkedGitLink).matches()) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/git_link", "http:// 또는 https:// 주소여야 합니다");
            }
            if (judged != null) {
              requireJudged(judged);
            }
          }

          // 다른 행위로 판정한 고치기 — 에이전트가 부를 수 없는 행위면 연결에서는 거부하고, 그 행위의 칸 밖을 바꾸면 쓰기 권한도 본다
          private void requireJudged(KindChecks.Judged other) {
            if (current.principalKind() != PrincipalKind.HUMAN_SESSION
                && !permissions.agentCallable(action)) {
              throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
            }
            Map<String, Object> kept = new LinkedHashMap<>(view(latest, true).fieldValues());
            other.fields().forEach(key -> kept.put(key, checkedValues.scalars().get(key)));
            boolean more =
                !Objects.equals(checkedTitle, latest.title())
                    || !Objects.equals(checkedDescription, latest.description())
                    || !Objects.equals(checkedGitLink, latest.gitLink())
                    || !KindValidator.validate(definition, kept).equals(checkedValues);
            if (more) {
              permissions.require(current, rule.action(), latest.projectId(), recordId);
            }
          }

          @Override
          public void checkVersion() {
            // 줄 ID와 생략된 칸은 잠근 최신 기록에서 읽는다. 휴지통 판정도 잠근 뒤 값으로 한다 — 그사이 옮기거나 꺼낸 것을 본다
            mapper.lineSeqForUpdate(recordId);
            latest = visible(current, recordId, null);
            if (latest.trashedAt() != null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있는 기록은 고치지 못합니다");
            }
            // 행위 판정은 잠그기 전에 읽은 판으로 했다 — 그사이 판이 바뀌었으면 그 판정을 쓰지 않는다
            if (latest.latestVersion() != row.latestVersion()) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
            if (latest.latestVersion() != request.baseVersion()) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
            Integer approved = latest.approvedVersion();
            if (approved != null && approved == latest.latestVersion()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인된 기록은 변경 요청으로만 바꿉니다");
            }
          }

          @Override
          public Saved apply() {
            int version = latest.latestVersion() + 1;
            List<LineKey> keys =
                writeVersion(
                    current,
                    latest.projectId(),
                    recordId,
                    version,
                    checkedTitle,
                    definition,
                    checkedValues,
                    null,
                    checkedDescription,
                    checkedGitLink);
            return new Saved(recordId, version, keys);
          }

          @Override
          public UUID targetId(Saved result) {
            return result.id();
          }

          @Override
          public Integer baseVersion() {
            return latest.latestVersion();
          }

          @Override
          public Integer newVersion(Saved result) {
            return result.version();
          }

          @Override
          public Class<Saved> resultType() {
            return Saved.class;
          }
        });
  }

  /** 이 고치기를 쓰기 행위 대신 다른 행위로 판정해야 하는가 — 종류가 정한다. 칸 경로 변경이 어긋난 꼴이면 여기서는 넘기고 검증에서 거부한다 */
  private KindChecks.@Nullable Judged judgedAs(
      RecordRow row, RecordUpdate request, @Nullable List<FieldChanges.Change> changes) {
    KindChecks check = checks.get(row.kind());
    if (check == null || (changes == null && request.fieldValues() == null)) {
      return null;
    }
    Map<String, Object> before = view(row, true).fieldValues();
    Map<String, Object> after = request.fieldValues();
    if (changes != null) {
      try {
        after = FieldChanges.apply(row.title(), before, FieldChanges.keyed(changes)).values();
      } catch (MlaaException e) {
        return null;
      }
    }
    return after == null ? null : check.judgedAs(before, after);
  }

  /**
   * 기능 영역의 입력 칸 — 번호(rg.no)는 받지 않고(422 schema_violation), 상태 승인은 사람 승인으로만(422 value_check_failed).
   * 만들 때 상태를 생략하면 후보.
   */
  private static Map<String, Object> areaInput(
      @Nullable Map<String, Object> given, boolean creating) {
    Map<String, Object> values = given == null ? new LinkedHashMap<>() : new LinkedHashMap<>(given);
    if (values.containsKey(AREA_NO)) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/field_values/" + AREA_NO, "번호는 서버가 매깁니다");
    }
    if ("승인".equals(values.get(AREA_STATUS))) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + AREA_STATUS, "승인은 사람 승인으로만 합니다");
    }
    if (creating) {
      values.putIfAbsent(AREA_STATUS, "후보");
    }
    return values;
  }

  /** 새 기록의 처음 값 — 종류 정의가 처음 값을 적은 칸은 서버가 넣는다(다른 값을 실어 보내면 받지 않는다) */
  private static @Nullable Map<String, Object> withInitial(
      KindDefinition definition, @Nullable Map<String, Object> given) {
    Map<String, Object> values = null;
    for (KindDefinition.Field field : definition.fields()) {
      String initial = field.initial();
      if (initial == null) {
        continue;
      }
      if (values == null) {
        values = given == null ? new LinkedHashMap<>() : new LinkedHashMap<>(given);
      }
      Object sent = values.get(field.key());
      if (sent != null && !initial.equals(sent)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + field.key(),
            "새 기록은 「" + initial + "」(으)로 시작합니다");
      }
      values.put(field.key(), initial);
    }
    return values == null ? given : values;
  }

  /** 요구의 입력 칸 — 적용 분야를 생략하면 빈 목록 */
  private static Map<String, Object> requirementInput(
      KindDefinition definition, @Nullable Map<String, Object> given) {
    Map<String, Object> values = given == null ? new LinkedHashMap<>() : new LinkedHashMap<>(given);
    if (hasField(definition, QUALITY_AREAS)) {
      values.putIfAbsent(QUALITY_AREAS, List.of());
    }
    return values;
  }

  private static boolean hasField(KindDefinition definition, String key) {
    return definition.fields().stream().anyMatch(field -> field.key().equals(key));
  }

  /** 공통 기능 영역은 폐기하지 못한다 — 직접 고치기 · 변경 요청 반영이 같은 검사를 지난다 */
  private void requireCommonKept(UUID recordId, String kind, @Nullable Map<String, Object> values) {
    if (kind.equals(AREA)
        && values != null
        && "폐기".equals(values.get(AREA_STATUS))
        && mapper.isCommonArea(recordId)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + AREA_STATUS, "공통 기능 영역은 폐기하지 못합니다");
    }
  }

  /** 생략(null)이면 앞 값, JSON null이면 비움, 글이면 그 글(빈 글은 비움) — 글이 아니거나 너무 길면 422 */
  private static @Nullable String optionalText(
      @Nullable JsonNode given, @Nullable String previous, String pointer, int max) {
    if (given == null) {
      return previous;
    }
    if (given.isNull()) {
      return null;
    }
    if (!given.isString()) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, pointer, "글이어야 합니다");
    }
    String text = given.asString();
    if (text.length() > max) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, pointer, "너무 깁니다(최대 " + max + "자)");
    }
    return blankToNull(text);
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value;
  }

  /** 다른 기록을 가리키는 칸은 같은 프로젝트의, 정해진 종류의, 휴지통에 없는 기록이어야 하고, 구성원을 가리키는 칸은 이 조직의 구성원이어야 한다 */
  private void requireRefs(
      UUID projectId, KindDefinition definition, KindValidator.Validated values) {
    for (KindDefinition.Field field : definition.fields()) {
      String refKind = field.refKind();
      Object value = values.scalars().get(field.key());
      if (field.type().equals("member")
          && value instanceof String memberId
          && !mapper.memberExists(UUID.fromString(memberId))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + field.key(), "이 조직의 구성원이어야 합니다");
      }
      if (refKind != null
          && value instanceof String id
          && !mapper.refExists(projectId, UUID.fromString(id), refKind)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + field.key(),
            "이 프로젝트의 " + refKind + " 기록이어야 합니다");
      }
    }
  }

  /** 참조 맞추기 뒤 다시 확인 — 검증 단계와 같은 검사를 대상이 잠긴 뒤에 한 번 더 한다(그사이 휴지통에 간 대상을 막는다) */
  private void requireRefsAfterLink(
      UUID projectId, KindDefinition definition, KindValidator.Validated values) {
    requireRefs(projectId, definition, values);
  }

  /** 그 종류를 가리키는 쪽으로 둔 짝의 대상 종류 — 꺼낼 때 이 기록이 이은 링크 가운데 이 종류의 상대만 본다 */
  private static List<String> guardedKinds(String kind) {
    return TRASH_GUARDS.entrySet().stream()
        .filter(guard -> guard.getValue().equals(kind))
        .map(Map.Entry::getKey)
        .sorted()
        .toList();
  }

  /**
   * 딸린 줄이 휴지통 검사를 받는 칸(종류 훅이 밝힌 칸)으로 가리키는 대상 가운데 앞 판(previous — null이면 전부)에 없던 것을 한 번씩 공유 잠금한다. 잡은
   * 것이 있으면 true — 부르는 쪽이 그 종류의 줄 검사를 잠근 뒤 값으로 다시 본다
   */
  private boolean lockNewLineTargets(
      KindDefinition definition,
      KindChecks check,
      KindValidator.Validated values,
      @Nullable Map<String, List<Map<String, Object>>> previous) {
    Set<String> fields = check.trashCheckedLineFields();
    if (fields.isEmpty()) {
      return false;
    }
    Set<String> before = previous == null ? Set.of() : lineTargets(definition, fields, previous);
    Set<UUID> targets = new TreeSet<>();
    for (String target : lineTargets(definition, fields, values.lines())) {
      if (!before.contains(target)) {
        targets.add(UUID.fromString(target.substring(target.indexOf('\u0001') + 1)));
      }
    }
    for (UUID target : targets) {
      mapper.lockShared(target);
    }
    return !targets.isEmpty();
  }

  /** 휴지통 검사를 받는 줄 칸이 가리키는 (칸 키, 대상 ID) */
  private static Set<String> lineTargets(
      KindDefinition definition, Set<String> fields, Map<String, List<Map<String, Object>>> lines) {
    Set<String> found = new HashSet<>();
    for (KindDefinition.LineArray array : definition.arrays()) {
      for (Map<String, Object> line : lines.getOrDefault(array.name(), List.of())) {
        for (String key : fields) {
          Object target = line.get(key);
          if (target != null) {
            found.add(key + '\u0001' + target);
          }
        }
      }
    }
    return found;
  }

  /** 앞 판의 줄 — 휴지통 검사를 받는 칸이 든 배열만 읽는다 */
  private Map<String, List<Map<String, Object>>> storedLines(
      KindDefinition definition, KindChecks check, UUID recordId, int version) {
    Set<String> fields = check.trashCheckedLineFields();
    Map<String, List<Map<String, Object>>> lines = new LinkedHashMap<>();
    for (KindDefinition.LineArray array : definition.arrays()) {
      if (array.fields().stream().anyMatch(field -> fields.contains(field.key()))) {
        lines.put(array.name(), lineStores.read(array, recordId, version));
      }
    }
    return lines;
  }

  /** 휴지통 꺼내기의 참조 확인 — 가리키는 대상을 칸 차례대로 공유 잠금으로 잡으며 본다(꺼내는 중에 대상이 휴지통에 가지 못한다) */
  private void requireRefsLocked(
      UUID projectId, KindDefinition definition, KindValidator.Validated values) {
    for (KindDefinition.Field field : definition.fields()) {
      String refKind = field.refKind();
      Object value = values.scalars().get(field.key());
      if (field.type().equals("member")
          && value instanceof String memberId
          && !mapper.memberExists(UUID.fromString(memberId))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + field.key(), "이 조직의 구성원이어야 합니다");
      }
      if (refKind != null
          && value instanceof String id
          && mapper.refExistsForShare(projectId, UUID.fromString(id), refKind) == null) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + field.key(),
            "이 프로젝트의 " + refKind + " 기록이어야 합니다");
      }
    }
  }

  /** 그 종류의 고유 검사(있으면) — 가리키는 칸의 검사를 지난 값에만 부른다. 보낸 계정이 없는 길(미리 검증 · 승인된 변경 요청의 반영)은 값 검사만 한다. */
  private void requireKindChecks(
      @Nullable CurrentAccount current,
      UUID projectId,
      @Nullable UUID recordId,
      KindDefinition definition,
      KindValidator.Validated values) {
    KindChecks check = checks.get(definition.kind());
    if (check != null) {
      if (current == null) {
        check.check(projectId, recordId, values.scalars());
      } else {
        check.check(current, projectId, recordId, values.scalars());
      }
      check.checkLines(projectId, recordId, values.lines());
      check.checkWithLines(projectId, recordId, values.scalars(), values.lines());
      check.arrange(current, projectId, recordId, values.scalars(), values.lines());
    }
  }

  private static String title(@Nullable String title) {
    if (title == null || title.isBlank()) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/title", "제목이 필요합니다");
    }
    return title.strip();
  }

  /** 화면이 정한 ID는 시각이 앞에 든 꼴(v7)이고 그 시각이 지금에서 하루 안이어야 한다 */
  private UUID newId(@Nullable UUID requested) {
    if (requested == null) {
      return Ids.next();
    }
    long millis = requested.getMostSignificantBits() >>> 16;
    long skew = Math.abs(clock.millis() - millis);
    if (requested.version() != 7 || skew > CLIENT_ID_SKEW.toMillis()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "새 기록의 ID가 맞는 꼴이 아닙니다");
    }
    return requested;
  }

  /** 버전 한 줄과 그 버전의 머리 표 줄 · 딸린 줄을 넣는다 — 새 줄의 짝을 돌려준다 */
  private List<LineKey> writeVersion(
      CurrentAccount current,
      UUID projectId,
      UUID recordId,
      int version,
      String title,
      KindDefinition definition,
      KindValidator.Validated values,
      @Nullable UUID changeRequestId,
      @Nullable String description,
      @Nullable String gitLink) {
    mapper.insertVersion(
        recordId,
        version,
        current.organizationId(),
        title,
        definition.defVer(),
        current.accountId(),
        json.writeValueAsString(HeadStores.kept(definition, values.scalars())),
        changeRequestId,
        description,
        gitLink,
        current.principalKind().origin(),
        current.connectionId());
    // 머리 표가 있는 종류 — 그 칸의 값은 머리 표에만 둔다(버전마다 한 줄, 같은 트랜잭션)
    headStores.insert(definition, current.organizationId(), recordId, version, values.scalars());
    // 칸이 다른 기록을 가리키면 그것도 추적 링크다 — 같은 트랜잭션에서 맞춘다
    List<FieldReferences.Reference> refs = new ArrayList<>();
    for (KindDefinition.Field field : definition.fields()) {
      String linkKind = field.linkKind();
      if (linkKind != null && values.scalars().get(field.key()) instanceof String id) {
        refs.add(new FieldReferences.Reference(field.key(), UUID.fromString(id), linkKind));
      }
    }
    references.sync(current.organizationId(), recordId, version, refs);
    // 새로 잇는 대상은 참조 맞추기가 공유 잠금으로 잡았다 — 그 아래서 휴지통에 가지 않았는지 다시 본다
    requireRefsAfterLink(projectId, definition, values);
    // 딸린 줄은 참조 맞추기가 잇지 않는다 — 휴지통 검사를 받는 줄 칸이 새로 가리키는 대상만 공유 잠금하고, 잡았으면 그 종류의 줄 검사를 다시 부른다
    KindChecks lineCheck = checks.get(definition.kind());
    if (lineCheck != null
        && lockNewLineTargets(
            definition,
            lineCheck,
            values,
            version > 1 ? storedLines(definition, lineCheck, recordId, version - 1) : null)) {
      UUID checked = version > 1 ? recordId : null;
      lineCheck.checkLines(projectId, checked, values.lines());
      lineCheck.checkWithLines(projectId, checked, values.scalars(), values.lines());
    }
    // 재확인 대상은 판이 승인본이 될 때만 연다(직접 승인 · 승인본 변경 반영 — approved). 초안 고치기는 만들지 않는다
    // 딸린 줄 — 줄 배열마다 종류 정의가 적은 줄 표에 넣는다. 줄 ID는 기록 하나에 한 차례(배열과 무관)로 매긴다
    List<LineKey> keys = new ArrayList<>();
    if (values.lines().values().stream().allMatch(List::isEmpty)) {
      return keys;
    }
    Integer seq = mapper.lineSeqForUpdate(recordId);
    if (seq == null) {
      throw new IllegalStateException("기록 줄이 없다");
    }
    int next = seq;
    Map<KindDefinition.LineArray, List<Integer>> ids = new LinkedHashMap<>();
    for (KindDefinition.LineArray array : definition.arrays()) {
      List<Map<String, Object>> lines = values.lines().getOrDefault(array.name(), List.of());
      if (lines.isEmpty()) {
        continue;
      }
      if (array.store() != null && array.store().position() != null) {
        ids.put(array, positions(array, lines, keys));
        continue;
      }
      Set<Integer> known = new HashSet<>(lineStores.lineIdsEver(array, recordId));
      List<Integer> lineIds = new ArrayList<>();
      for (Map<String, Object> line : lines) {
        Object given = line.get(KindValidator.LINE_ID);
        if (given instanceof Integer id) {
          // 이미 있던 줄만 같은 ID로 온다 — 쓰지 않은 번호나 앞으로 매길 번호는 받지 않는다
          if (!known.contains(id)) {
            throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "없는 줄 ID입니다 — " + id);
          }
          lineIds.add(id);
        } else {
          int lineId = next++;
          lineIds.add(lineId);
          Object clientKey = line.get(KindValidator.CLIENT_KEY);
          if (clientKey instanceof String key) {
            keys.add(new LineKey(array.name(), key, lineId));
          }
        }
      }
      ids.put(array, lineIds);
    }
    if (next != seq) {
      // 다음 줄 ID를 먼저 올리고 줄을 넣는다(DB가 「줄 ID < 다음 줄 ID」를 본다)
      mapper.setLineSeq(recordId, next);
    }
    for (Map.Entry<KindDefinition.LineArray, List<Integer>> entry : ids.entrySet()) {
      KindDefinition.LineArray array = entry.getKey();
      // 번호 없이 온 새 줄의 번호는 여기서 매긴다(기록을 잠근 뒤라 겹치지 않는다) — 걷어낸 번호는 다시 쓰지 않는다
      int reused = lineStores.number(array, recordId, values.lines().get(array.name()));
      if (reused >= 0) {
        KindDefinition.LineNumber number = Objects.requireNonNull(array.number());
        throw MlaaException.field(
            ErrorCode.SCHEMA_VIOLATION,
            "/field_values/"
                + array.name()
                + "/"
                + reused
                + "/"
                + number.field().replace("~", "~0").replace("/", "~1"),
            "이 기록에서 이미 쓴 번호는 새 줄에 다시 쓰지 않습니다 — 번호를 비워 보내면 서버가 매깁니다");
      }
      lineStores.insert(
          array,
          current.organizationId(),
          recordId,
          version,
          values.lines().get(array.name()),
          entry.getValue());
    }
    return keys;
  }

  /** 차례가 곧 줄 ID인 줄 배열 — 받은 line_id는 보지 않고 보낸 차례(0부터)로 다시 매긴다. 줄 ID 번호를 쓰지 않는다 */
  private static List<Integer> positions(
      KindDefinition.LineArray array, List<Map<String, Object>> lines, List<LineKey> keys) {
    List<Integer> positions = new ArrayList<>();
    for (int i = 0; i < lines.size(); i++) {
      if (lines.get(i).get(KindValidator.CLIENT_KEY) instanceof String key) {
        keys.add(new LineKey(array.name(), key, i));
      }
      positions.add(i);
    }
    return positions;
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
    RecordRow row = visible(current, recordId, null);
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    return writes.execute(
        new WriteCommand(current, row.projectId(), rule.action(), recordId, requestKey),
        new WriteStep<Moved>() {
          private RecordRow latest = row;
          private boolean trash;
          private KindValidator.@Nullable Validated discarded;

          @Override
          public void checkVersion() {
            mapper.lineSeqForUpdate(recordId);
            latest = visible(current, recordId, null);
            if (latest.trashedAt() != null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 휴지통에 있는 기록입니다");
            }
            if (latest.latestVersion() != baseVersion) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
          }

          @Override
          public void validate() {
            if (mapper.isCommonArea(recordId)) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "공통 기능 영역은 지우지 못합니다");
            }
            Integer approved = latest.approvedVersion();
            if (approved == null) {
              // 요구가 가리키는 기능 영역은 휴지통에 넣지 못한다 — 가리키는 요구를 먼저 옮기거나 풀어야 한다
              String pointingKind = TRASH_GUARDS.get(latest.kind());
              if (pointingKind != null) {
                int pointing =
                    mapper.countReferrersOfKind(recordId, latest.projectId(), null, pointingKind);
                if (pointing > 0) {
                  throw new MlaaException(
                      ErrorCode.VALUE_CHECK_FAILED,
                      "이 기능 영역을 가리키는 요구 "
                          + pointing
                          + "건이 있어 휴지통에 넣지 못합니다 — 그 요구를 다른 기능 영역으로 옮기거나 휴지통에 넣은 뒤 다시 하세요");
                }
              }
              trash = true;
              return;
            }
            if (approved == latest.latestVersion()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인된 기록은 변경 요청으로만 범위에서 뺍니다");
            }
            String status = statusField(definition);
            Map<String, Object> values = view(latest, hasLines(definition)).fieldValues();
            if ("폐기".equals(values.get(status))) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 범위에서 뺀 기록입니다");
            }
            values.put(status, "폐기");
            discarded = KindValidator.validate(definition, values);
            requireRefs(latest.projectId(), definition, discarded);
            requireKindChecks(current, latest.projectId(), recordId, definition, discarded);
          }

          @Override
          public Moved apply() {
            if (trash) {
              if (mapper.trash(recordId, current.accountId()) != 1) {
                throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 휴지통에 있는 기록입니다");
              }
              return new Moved(recordId, latest.latestVersion());
            }
            int version = latest.latestVersion() + 1;
            writeVersion(
                current,
                latest.projectId(),
                recordId,
                version,
                title(latest.title()),
                definition,
                Objects.requireNonNull(discarded),
                null,
                latest.description(),
                latest.gitLink());
            return new Moved(recordId, version);
          }

          @Override
          public UUID targetId(Moved result) {
            return result.id();
          }

          @Override
          public Integer baseVersion() {
            return latest.latestVersion();
          }

          @Override
          public @Nullable Integer newVersion(Moved result) {
            return trash ? null : result.version();
          }

          @Override
          public @Nullable String auditNote() {
            return trash ? "휴지통으로" : null;
          }

          @Override
          public Class<Moved> resultType() {
            return Moved.class;
          }
        });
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
    RecordRow row = visible(current, recordId, null);
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    return writes.execute(
        new WriteCommand(current, row.projectId(), rule.action(), recordId, requestKey),
        new WriteStep<Moved>() {
          private RecordRow latest = row;
          private boolean untrash;
          private KindValidator.@Nullable Validated restored;

          @Override
          public void checkVersion() {
            mapper.lineSeqForUpdate(recordId);
            latest = visible(current, recordId, null);
            if (latest.latestVersion() != baseVersion) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
          }

          @Override
          public void validate() {
            Map<String, Object> values = view(latest, hasLines(definition)).fieldValues();
            if (latest.trashedAt() != null) {
              untrash = true;
              KindValidator.Validated kept = KindValidator.validate(definition, values);
              requireRefsLocked(latest.projectId(), definition, kept);
              // 딸린 줄이 휴지통 검사를 받는 칸으로 가리키는 대상은 전부 공유 잠금 — 아래 종류 검사가 잠근 뒤 값으로 본다
              KindChecks lineCheck = checks.get(definition.kind());
              if (lineCheck != null) {
                lockNewLineTargets(definition, lineCheck, kept, null);
              }
              // 꺼내면 이 기록이 이은 링크도 다시 산다 — 휴지통 넣기가 세어 막는 짝의 상대만 공유 잠금으로 잡으며 휴지통에 없음을 본다
              List<String> guarded = guardedKinds(latest.kind());
              for (UUID target :
                  guarded.isEmpty() ? List.<UUID>of() : mapper.openLinkTargets(recordId, guarded)) {
                if (mapper.liveForShare(target) == null) {
                  throw new MlaaException(
                      ErrorCode.VALUE_CHECK_FAILED,
                      "휴지통에 있는 기록으로 이은 링크가 있어 꺼내지 못합니다 — 그 링크를 끊거나 상대를 먼저 꺼내세요");
                }
              }
              requireKindChecks(current, latest.projectId(), recordId, definition, kept);
              return;
            }
            String status = statusField(definition);
            if (!"폐기".equals(values.get(status))) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있거나 범위에서 뺀 기록만 복원합니다");
            }
            Integer approved = latest.approvedVersion();
            if (approved != null && approved == latest.latestVersion()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인된 기록은 변경 요청으로만 복원합니다");
            }
            String before = mapper.lastStatusBeforeDiscard(recordId, status);
            values.put(status, before == null ? firstNotDiscarded(definition, status) : before);
            restored = KindValidator.validate(definition, values);
            requireRefs(latest.projectId(), definition, restored);
            requireKindChecks(current, latest.projectId(), recordId, definition, restored);
          }

          @Override
          public Moved apply() {
            if (untrash) {
              if (mapper.untrash(recordId) != 1) {
                throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 없는 기록입니다");
              }
              return new Moved(recordId, latest.latestVersion());
            }
            int version = latest.latestVersion() + 1;
            writeVersion(
                current,
                latest.projectId(),
                recordId,
                version,
                title(latest.title()),
                definition,
                Objects.requireNonNull(restored),
                null,
                latest.description(),
                latest.gitLink());
            return new Moved(recordId, version);
          }

          @Override
          public UUID targetId(Moved result) {
            return result.id();
          }

          @Override
          public Integer baseVersion() {
            return latest.latestVersion();
          }

          @Override
          public @Nullable Integer newVersion(Moved result) {
            return untrash ? null : result.version();
          }

          @Override
          public @Nullable String auditNote() {
            return untrash ? "휴지통에서 꺼냄" : null;
          }

          @Override
          public Class<Moved> resultType() {
            return Moved.class;
          }
        });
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
    RecordRow row = visible(current, recordId, null);
    KindDefinition definition = kinds.find(row.kind());
    KindRule rule = mapper.kindRule(row.projectId(), row.kind());
    if (definition == null || rule == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 프로젝트에서 쓰지 않는 기록 종류입니다");
    }
    // 없는 버전은 없는 것으로 답한다(404)
    RecordRow target = visible(current, recordId, toVersion);
    Map<String, Object> old = new LinkedHashMap<>(view(target, true).fieldValues());
    // 다른 행위로 판정하는 칸이 달라지면 그 행위의 권한도 함께 본다 — 쓰기 권한은 늘 본다
    KindChecks.Judged judged =
        judgedAs(row, new RecordUpdate(baseVersion, target.title(), old), null);
    return writes.execute(
        new WriteCommand(current, row.projectId(), rule.action(), recordId, requestKey),
        new WriteStep<Saved>() {
          private RecordRow latest = row;
          private KindValidator.@Nullable Validated checked;

          @Override
          public void checkVersion() {
            // 휴지통 판정은 잠근 뒤 값으로 한다
            mapper.lineSeqForUpdate(recordId);
            latest = visible(current, recordId, null);
            if (latest.trashedAt() != null) {
              throw new MlaaException(
                  ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있는 기록은 되돌리지 못합니다 — 먼저 휴지통에서 꺼내세요");
            }
            // 행위 판정은 잠그기 전에 읽은 판으로 했다 — 그사이 판이 바뀌었으면 그 판정을 쓰지 않는다
            if (latest.latestVersion() != row.latestVersion()) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
            if (latest.latestVersion() != baseVersion) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
            Integer approved = latest.approvedVersion();
            if (approved != null && approved == latest.latestVersion()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인된 기록은 변경 요청으로만 바꿉니다");
            }
          }

          @Override
          public void validate() {
            if (toVersion == latest.latestVersion()) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/to_version", "지금 버전입니다 — 지난 버전을 고르세요");
            }
            Map<String, Object> now = view(latest, true).fieldValues();
            for (KindDefinition.Field field : definition.fields()) {
              List<String> values = field.values();
              if (!field.key().endsWith(".status") || values == null) {
                continue;
              }
              Object before = old.get(field.key());
              Object present = now.get(field.key());
              if (values.contains("폐기") && "폐기".equals(present)) {
                throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "범위에서 뺀 기록은 복원으로 되돌립니다");
              }
              if (values.contains("폐기") && "폐기".equals(before)) {
                throw MlaaException.field(
                    ErrorCode.VALUE_CHECK_FAILED,
                    "/to_version",
                    "범위에서 뺀 버전으로는 되돌리지 않습니다 — 범위에서 빼려면 지우기를 쓰세요");
              }
              if ("승인".equals(before) && !"승인".equals(present)) {
                throw MlaaException.field(
                    ErrorCode.VALUE_CHECK_FAILED,
                    "/to_version",
                    "승인 상태인 버전으로는 되돌리지 않습니다 — 승인은 승인 절차로만 됩니다");
              }
            }
            requireCommonKept(recordId, latest.kind(), old);
            KindValidator.Validated values = KindValidator.validate(definition, old);
            if (Objects.equals(target.title(), latest.title())
                && Objects.equals(target.description(), latest.description())
                && Objects.equals(target.gitLink(), latest.gitLink())
                && KindValidator.validate(definition, now).equals(values)) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/to_version", "지금 버전과 내용이 같습니다 — 새 버전을 만들지 않습니다");
            }
            requireRefs(latest.projectId(), definition, values);
            requireKindChecks(current, latest.projectId(), recordId, definition, values);
            if (judged != null) {
              if (current.principalKind() != PrincipalKind.HUMAN_SESSION
                  && !permissions.agentCallable(judged.actionId())) {
                throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
              }
              permissions.require(current, judged.actionId(), latest.projectId(), recordId);
            }
            checked = values;
          }

          @Override
          public Saved apply() {
            int version = latest.latestVersion() + 1;
            List<LineKey> keys =
                writeVersion(
                    current,
                    latest.projectId(),
                    recordId,
                    version,
                    title(target.title()),
                    definition,
                    Objects.requireNonNull(checked),
                    null,
                    target.description(),
                    target.gitLink());
            return new Saved(recordId, version, keys);
          }

          @Override
          public UUID targetId(Saved result) {
            return result.id();
          }

          @Override
          public Integer baseVersion() {
            return latest.latestVersion();
          }

          @Override
          public Integer newVersion(Saved result) {
            return result.version();
          }

          @Override
          public String auditNote() {
            return "되돌림;되돌린 버전=" + toVersion;
          }

          @Override
          public Class<Saved> resultType() {
            return Saved.class;
          }
        });
  }

  private static boolean hasLines(KindDefinition definition) {
    return definition.lineArrays() != null && !definition.lineArrays().isEmpty();
  }

  /** 범위에서 빼기에 쓰는 상태 칸 — 「폐기」 값을 가진 상태 칸. 없으면 그 종류는 범위에서 빼지 않는다 */
  private static String statusField(KindDefinition definition) {
    for (KindDefinition.Field field : definition.fields()) {
      List<String> values = field.values();
      if (field.key().endsWith(".status") && values != null && values.contains("폐기")) {
        return field.key();
      }
    }
    throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 종류는 범위에서 빼지 않습니다");
  }

  /** 앞 상태를 찾지 못했을 때 — 상태 칸의 첫 값(폐기 아닌 것) */
  private static String firstNotDiscarded(KindDefinition definition, String key) {
    for (KindDefinition.Field field : definition.fields()) {
      List<String> values = field.values();
      if (field.key().equals(key) && values != null) {
        for (String value : values) {
          if (!value.equals("폐기")) {
            return value;
          }
        }
      }
    }
    throw new IllegalStateException("상태 칸에 폐기 아닌 값이 없다 — " + key);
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
          RecordRow row = visible(current, recordId, null);
          String search = conditions.search();
          List<Referrer> items =
              mapper
                  .referrers(
                      recordId, row.projectId(), search, conditions.size(), conditions.offset())
                  .stream()
                  .map(RecordService::referrer)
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

  // ---------------------------------------------------------------- 다른 모듈이 쓰는 면

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void lock(UUID recordId) {
    mapper.lineSeqForUpdate(recordId);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public @Nullable Snapshot find(UUID recordId, @Nullable Integer version) {
    RecordRow row = mapper.record(recordId, version);
    KindRule rule = row == null ? null : mapper.kindRule(row.projectId(), row.kind());
    if (row == null || rule == null) {
      return null;
    }
    RecordView view = view(row, true);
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

  @Override
  public @Nullable HeadTable headTable(String kind) {
    KindDefinition definition = kinds.find(kind);
    KindDefinition.HeadStore store = definition == null ? null : definition.store();
    return store == null ? null : new HeadTable(store.table(), store.columns());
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
    title(title);
    KindValidator.Validated validated = KindValidator.validate(definition, values);
    requireRefs(projectId, definition, validated);
    requireKindChecks(null, projectId, null, definition, validated);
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
    requireCommonKept(recordId, latest.kind(), values);
    KindValidator.Validated validated = KindValidator.validate(definition, values);
    requireRefs(latest.projectId(), definition, validated);
    // 승인된 변경 요청의 반영 — 「누가 고르나」 규칙은 승인이 이미 판단했으므로 값 검사만 한다
    requireKindChecks(null, latest.projectId(), recordId, definition, validated);
    // 변경 요청이 바꾸지 않는 버전 칸(설명 · Git 링크)은 앞 버전 그대로
    writeVersion(
        current,
        latest.projectId(),
        recordId,
        version,
        title(title),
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
    writeVersion(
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

  @Override
  public @Nullable KindTraits kindTraits(String kind) {
    KindDefinition definition = kinds.find(kind);
    return definition == null
        ? null
        : new KindTraits(definition.canAssign(), definition.canRequestApproval());
  }

  @Override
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
    requireVisible(current, projectId);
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
      RecordView view = view(row, false);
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
    return view(visible(current, recordId, version), true);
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
          RecordView from = view(visible(current, recordId, fromVersion), true);
          RecordView to = view(visible(current, recordId, toVersion), true);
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
    requireVisible(current, projectId);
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
    List<RecordView> items = views(mapper.records(projectId, kind, trash, conditions), withLines);
    return new RecordPage(
        items,
        mapper.countRecords(projectId, kind, trash, conditions),
        conditions.page(),
        conditions.size());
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
    requireVisible(current, projectId);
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
        withLines || needle != null ? lineSets(rows) : Map.of();
    Map<RecordVersionKey, Map<String, Integer>> counts =
        withLines || needle != null ? sizes(loaded) : lineCounts(rows);
    Map<RecordVersionKey, Map<String, Object>> heads = headValues(rows);
    List<RecordView> views =
        rows.stream()
            .map(row ->
                requirementView(
                    row,
                    view(
                        row,
                        withLines,
                        counts.getOrDefault(key(row), Map.of()),
                        withLines ? loaded.getOrDefault(key(row), Map.of()) : null,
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
                      loaded.getOrDefault(key(row), Map.of()).getOrDefault(LINES, List.of()),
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
    visible(current, recordId, null);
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

  /** 기록이 든 프로젝트의 내용을 볼 수 없으면 없는 것으로 답한다 */
  private RecordRow visible(CurrentAccount current, UUID recordId, @Nullable Integer version) {
    RecordRow row = mapper.record(recordId, version);
    if (row == null || !permissions.allowed(current, "P-VIEW-CONTENT", row.projectId())) {
      audit.denied(current, "P-VIEW-CONTENT", recordId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    return row;
  }

  /** 프로젝트가 이 조직에 없거나 내용을 볼 수 없으면 없는 것으로 답한다 */
  private void requireVisible(CurrentAccount current, UUID projectId) {
    if (!mapper.projectExists(projectId)
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      audit.denied(current, "P-VIEW-CONTENT", projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
  }

  private RecordView view(RecordRow row, boolean withLines) {
    return view(row, withLines, null, null, headValues(List.of(row)));
  }

  /** 기록 한 버전의 보기 — 미리 센 줄 수(counted)나 미리 읽은 줄(loaded)이 있으면 그것을 쓴다. 머리 표 값(heads)은 늘 미리 읽어 준다 */
  private RecordView view(
      RecordRow row,
      boolean withLines,
      @Nullable Map<String, Integer> counted,
      @Nullable Map<String, List<Map<String, Object>>> loaded,
      Map<RecordVersionKey, Map<String, Object>> heads) {
    Map<String, Object> values =
        new LinkedHashMap<>(json.readValue(row.fieldValues(), new TypeReference<>() {}));
    KindDefinition definition = kinds.find(row.kind());
    if (definition != null) {
      // 머리 표가 있는 종류 — 머리 표의 값을 붙여 값 묶음 하나로 돌려준다
      values = HeadStores.merged(definition, key(row), values, heads);
    }
    Map<String, Integer> counts = new LinkedHashMap<>();
    if (definition != null) {
      for (KindDefinition.LineArray array : definition.arrays()) {
        if (withLines) {
          List<Map<String, Object>> lines =
              loaded != null
                  ? loaded.getOrDefault(array.name(), List.of())
                  : lineStores.read(array, row.id(), row.version());
          values.put(array.name(), lines);
          counts.put(array.name(), lines.size());
        } else if (counted != null) {
          counts.put(array.name(), counted.getOrDefault(array.name(), 0));
        }
      }
      if (!withLines && counted == null && !definition.arrays().isEmpty()) {
        counts.putAll(lineCounts(List.of(row)).getOrDefault(key(row), Map.of()));
      }
    }
    Integer approved = row.approvedVersion();
    String state = "초안";
    if (approved != null) {
      state = approved == row.latestVersion() ? "승인" : "승인 뒤 고침";
    }
    return new RecordView(
        row.id(),
        row.kind(),
        row.no(),
        row.title(),
        row.version(),
        approved,
        state,
        values,
        row.at(),
        row.accountId(),
        counts,
        row.description(),
        row.gitLink(),
        row.trashedAt(),
        row.trashedById());
  }

  private static RecordVersionKey key(RecordRow row) {
    return new RecordVersionKey(row.id(), row.version());
  }

  /** 여러 기록 버전의 딸린 줄 수 — 줄 표마다 한 번씩 센다(그 종류에 줄 배열이 있을 때만 싣는다) */
  private Map<RecordVersionKey, Map<String, Integer>> lineCounts(List<RecordRow> rows) {
    List<Map.Entry<RecordVersionKey, KindDefinition>> versions = new ArrayList<>();
    for (RecordRow row : rows) {
      KindDefinition definition = kinds.find(row.kind());
      if (definition != null && !definition.arrays().isEmpty()) {
        versions.add(Map.entry(key(row), definition));
      }
    }
    return versions.isEmpty() ? Map.of() : lineStores.counts(versions);
  }

  /** 여러 기록 버전의 머리 표 값 — 머리 표마다 한 번씩 읽는다(머리 표가 있는 종류만) */
  private Map<RecordVersionKey, Map<String, Object>> headValues(List<RecordRow> rows) {
    List<Map.Entry<RecordVersionKey, KindDefinition>> versions = new ArrayList<>();
    for (RecordRow row : rows) {
      KindDefinition definition = kinds.find(row.kind());
      if (definition != null && definition.store() != null) {
        versions.add(Map.entry(key(row), definition));
      }
    }
    return versions.isEmpty() ? Map.of() : headStores.read(versions);
  }

  /** 여러 기록 버전의 딸린 줄 — 줄 표마다 한 번씩 읽는다 */
  private Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> lineSets(
      List<RecordRow> rows) {
    List<Map.Entry<RecordVersionKey, KindDefinition>> versions = new ArrayList<>();
    for (RecordRow row : rows) {
      KindDefinition definition = kinds.find(row.kind());
      if (definition != null && !definition.arrays().isEmpty()) {
        versions.add(Map.entry(key(row), definition));
      }
    }
    return versions.isEmpty() ? Map.of() : lineStores.readMany(versions);
  }

  /** 읽은 줄에서 배열마다 줄 수 */
  private static Map<RecordVersionKey, Map<String, Integer>> sizes(
      Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> loaded) {
    Map<RecordVersionKey, Map<String, Integer>> sizes = new LinkedHashMap<>();
    loaded.forEach((key, arrays) -> {
      Map<String, Integer> counts = new LinkedHashMap<>();
      arrays.forEach((name, lines) -> counts.put(name, lines.size()));
      sizes.put(key, counts);
    });
    return sizes;
  }

  /** 여러 줄의 보기 — 줄 수나 줄을 줄 표마다 한 번에 읽는다(쪽 크기만큼 질의하지 않는다) */
  private List<RecordView> views(List<RecordRow> rows, boolean withLines) {
    Map<RecordVersionKey, Map<String, Object>> heads = headValues(rows);
    if (withLines) {
      Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> lines = lineSets(rows);
      return rows.stream()
          .map(row -> view(row, true, null, lines.getOrDefault(key(row), Map.of()), heads))
          .toList();
    }
    Map<RecordVersionKey, Map<String, Integer>> counts = lineCounts(rows);
    return rows.stream()
        .map(row -> view(row, false, counts.getOrDefault(key(row), Map.of()), null, heads))
        .toList();
  }
}
