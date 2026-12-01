package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.changerequest.domain.ChangeLine;
import dev.mlaa.foundation.changerequest.domain.ChangeRequestRow;
import dev.mlaa.foundation.changerequest.domain.FirstLevelRow;
import dev.mlaa.foundation.changerequest.domain.ImpactFingerprint;
import dev.mlaa.foundation.changerequest.domain.ImpactScope;
import dev.mlaa.foundation.changerequest.domain.RecordBrief;
import dev.mlaa.foundation.changerequest.domain.SameRequestLink;
import dev.mlaa.foundation.changerequest.domain.WalkRow;
import dev.mlaa.foundation.changerequest.dto.ImpactPreviewDtos;
import dev.mlaa.foundation.changerequest.mapper.ChangeRequestMapper;
import dev.mlaa.foundation.changerequest.mapper.ImpactPreviewMapper;
import dev.mlaa.foundation.changerequest.mapper.TraceLinkMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ImpactPreviewPort;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 승인 전 영향 — 판을 승인본으로 만드는 승인이 낳을 재확인 대상(1단계)을 한 질의로 계산하고, 그 계산 줄 그대로 연다.
 *
 * <p>1단계 = 대상의 새 판보다 옛 판을 가리키는 끊지 않은 들어오는 링크(모든 종류). 같은 변경 요청의 다른 대상이 출발인 줄은 빼고 수만 센다 — 반영 때 그 링크를
 * 끊고 새 판으로 다시 잇기 때문이다(서로 재확인 없음). 반영은 대상을 잠근 뒤 계획을 계산하고, 쓰기 뒤에 다시 질의하지 않고 계획 줄로 연다.
 */
@Service
public class ImpactPreviewService implements ImpactPreviewPort {

  static final String CREATES = "재확인 생김";
  static final String NO_LINKS = "재확인 없음 — 가리키는 링크 없음";
  static final String DRAFTS = "재확인 없음 — 초안 대상";
  static final String MIXED = "반영할 수 없음 — 승인본과 초안이 섞임";
  static final String STALE = "반영할 수 없음 — 대상이 그사이 바뀜";

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final int MAX_PAGE_SIZE = 200;

  private final ImpactPreviewMapper mapper;
  private final ChangeRequestMapper changeRequests;
  private final TraceLinkMapper links;
  private final RecordAccess records;
  private final AssignmentReader assignments;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final Clock clock;

  ImpactPreviewService(
      ImpactPreviewMapper mapper,
      ChangeRequestMapper changeRequests,
      TraceLinkMapper links,
      @Lazy RecordAccess records,
      @Lazy AssignmentReader assignments,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      Clock clock) {
    this.mapper = mapper;
    this.changeRequests = changeRequests;
    this.links = links;
    this.records = records;
    this.assignments = assignments;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.clock = clock;
  }

  // ---------------------------------------------------------------- 조회

  /**
   * 변경 요청 하나의 승인 전 영향 — 보기 권한(승인 권한 없어도 됨). 저장하지 않고 열 때마다 계산한다. 1단계 줄은 화면 정렬(대상 번호 → 영향 기록 번호 → 종류
   * → 출발 줄 → 상대 줄)로 쪽을 나눈다 — 지문 정렬과 별개.
   */
  @Transactional(readOnly = true)
  public ImpactPreviewDtos.Preview preview(
      CurrentAccount current, UUID changeRequestId, int page, int size) {
    return AuditLog.attempt(
        audit,
        current,
        VIEW,
        changeRequestId,
        () -> previewWork(current, changeRequestId, page, size));
  }

  private ImpactPreviewDtos.Preview previewWork(
      CurrentAccount current, UUID changeRequestId, int page, int size) {
    scope.organization(current.organizationId());
    ChangeRequestRow row = changeRequests.find(changeRequestId);
    if (row == null || !permissions.allowed(current, VIEW, row.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (!row.status().equals("열림")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 닫힌 변경 요청입니다");
    }
    Computed computed = compute(changeRequestId);
    Plan plan = computed.plan();
    Map<UUID, Integer> causeVersions = new HashMap<>();
    computed.targets().forEach(t -> causeVersions.put(t.recordId(), t.seenVersion() + 1));
    Set<UUID> ids = new LinkedHashSet<>(causeVersions.keySet());
    computed.found().forEach(found -> ids.add(found.fromId()));
    Map<UUID, RecordBrief> briefs = new HashMap<>();
    if (!ids.isEmpty()) {
      mapper.records(ids).forEach(brief -> briefs.put(brief.id(), brief));
    }

    List<ImpactPreviewDtos.Target> targets = new ArrayList<>();
    for (Target target : computed.targets()) {
      RecordBrief brief = briefs.get(target.recordId());
      targets.add(
          new ImpactPreviewDtos.Target(
              target.recordId(),
              brief == null ? "" : brief.kind(),
              brief == null ? "" : brief.no(),
              brief == null ? null : brief.title(),
              target.seenVersion(),
              brief == null ? target.seenVersion() : brief.latest(),
              target.seenVersion() + 1));
    }

    List<Row> created = plan.rows().stream().filter(r -> !r.alreadyOpen()).toList();
    ImpactPreviewDtos.First first =
        new ImpactPreviewDtos.First(
            created.size(),
            (int) created.stream().map(Row::fromId).distinct().count(),
            plan.rows().size() - created.size(),
            plan.sameRequest());
    ImpactScope later = later(computed);

    Map<UUID, AssignmentReader.Current> assigned = assigned(briefs.values());
    Map<UUID, String> causeNumbers = new HashMap<>();
    causeVersions
        .keySet()
        .forEach(id -> {
          RecordBrief brief = briefs.get(id);
          causeNumbers.put(id, brief == null ? "" : brief.no());
        });
    List<ImpactPreviewDtos.Item> items = new ArrayList<>();
    for (FirstLevelRow found : computed.found()) {
      RecordBrief brief = briefs.get(found.fromId());
      if (brief == null) {
        continue;
      }
      UUID areaId = brief.areaId() == null ? null : parse(brief.areaId());
      AssignmentReader.Shown shown =
          AssignmentReader.shown(
              assigned.get(brief.id()), areaId == null ? null : assigned.get(areaId));
      items.add(
          new ImpactPreviewDtos.Item(
              found.causeId(),
              causeVersions.getOrDefault(found.causeId(), 0),
              found.fromId(),
              brief.kind(),
              brief.no(),
              brief.title(),
              found.fromLatest(),
              found.kind(),
              found.viaField(),
              found.viaVersion(),
              found.fromItem(),
              found.toItem(),
              shown == null
                  ? null
                  : new ImpactPreviewDtos.Assignee(
                      shown.memberId(), shown.sourceRecordId(), shown.inherited()),
              found.alreadyOpen() ? "이미 열림" : "생김",
              brief.archived()));
    }
    items.sort(
        Comparator.comparing(
                (ImpactPreviewDtos.Item item) -> causeNumbers.getOrDefault(item.causeId(), ""))
            .thenComparing(ImpactPreviewDtos.Item::causeId)
            .thenComparing(ImpactPreviewDtos.Item::no)
            .thenComparing(ImpactPreviewDtos.Item::viaKind)
            .thenComparing(ImpactPreviewDtos.Item::fromItem, ImpactPreviewService::compareLine)
            .thenComparing(ImpactPreviewDtos.Item::toItem, ImpactPreviewService::compareLine));
    int limit = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
    int at = Math.max(1, page);
    long offset = (long) (at - 1) * limit;
    List<ImpactPreviewDtos.Item> shownItems =
        offset >= items.size()
            ? List.of()
            : List.copyOf(
                items.subList((int) offset, (int) Math.min(items.size(), offset + limit)));
    return new ImpactPreviewDtos.Preview(
        plan.fingerprint(),
        OffsetDateTime.now(clock),
        plan.effect(),
        targets,
        first,
        new ImpactPreviewDtos.Later(
            later.records(),
            later.byDepth().stream()
                .map(depth -> new ImpactPreviewDtos.Depth(depth.depth(), depth.records()))
                .toList(),
            later.maxDepth(),
            later.cutOff()),
        shownItems,
        items.size(),
        at,
        limit);
  }

  /** 그 뒤 후보 — 1단계 기록에서 깊이 상한까지 걷고, 상한 깊이 기록을 가리키는 바깥 링크가 있으면 「더 있음」 */
  private ImpactScope later(Computed computed) {
    Set<UUID> seeds = new LinkedHashSet<>();
    computed.found().forEach(found -> seeds.add(found.fromId()));
    if (seeds.isEmpty()) {
      return ImpactScope.of(List.of(), Set.of(), false);
    }
    UUID organizationId = organizationOf(computed.targets().get(0).recordId());
    Set<UUID> exclude = new HashSet<>();
    computed.targets().forEach(target -> exclude.add(target.recordId()));
    List<WalkRow> walked = mapper.walk(organizationId, seeds, ImpactScope.MAX_DEPTH);
    List<UUID> frontier =
        walked.stream()
            .filter(row -> row.depth() == ImpactScope.MAX_DEPTH && !exclude.contains(row.id()))
            .map(WalkRow::id)
            .toList();
    boolean cutOff = false;
    if (!frontier.isEmpty()) {
      Set<UUID> known = new HashSet<>(exclude);
      walked.forEach(row -> known.add(row.id()));
      cutOff = mapper.beyond(organizationId, frontier, known);
    }
    return ImpactScope.of(walked, exclude, cutOff);
  }

  /** 영향 기록과 그 소속 기능 영역의 지금 담당 */
  private Map<UUID, AssignmentReader.Current> assigned(Collection<RecordBrief> briefs) {
    Set<UUID> ids = new LinkedHashSet<>();
    for (RecordBrief brief : briefs) {
      ids.add(brief.id());
      UUID area = brief.areaId() == null ? null : parse(brief.areaId());
      if (area != null) {
        ids.add(area);
      }
    }
    return ids.isEmpty() ? Map.of() : assignments.current(ids);
  }

  private static @Nullable UUID parse(String id) {
    try {
      return UUID.fromString(id);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  /** 줄 ID는 수 — 빈 값이 앞 */
  private static int compareLine(@Nullable String a, @Nullable String b) {
    if (a == null || b == null) {
      return a == null ? (b == null ? 0 : -1) : 1;
    }
    return Long.compare(Long.parseLong(a), Long.parseLong(b));
  }

  // ---------------------------------------------------------------- 계획

  /**
   * 대상 하나의 판정 — 계산에 쓴 값.
   *
   * @param recordId 대상 기록
   * @param seenVersion 제안이 본 판
   * @param snapshot 대상의 지금 모습(없어졌으면 null)
   */
  record Target(UUID recordId, int seenVersion, RecordAccess.@Nullable Snapshot snapshot) {}

  /**
   * 계획과 그 계획을 낸 대상 · 질의 줄.
   *
   * @param plan 계획
   * @param targets 대상(줄 차례)
   * @param found 1단계 질의 줄(계획 줄과 같은 차례)
   */
  record Computed(Plan plan, List<Target> targets, List<FirstLevelRow> found) {}

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Plan planForChangeRequest(UUID changeRequestId) {
    return compute(changeRequestId).plan();
  }

  /** 변경 요청의 대상과 계획 — 대상 판정(효과)은 반영의 판정과 같은 차례(없어짐 · 판 바뀜 → 섞임) */
  Computed compute(UUID changeRequestId) {
    Map<UUID, Integer> seen = new LinkedHashMap<>();
    for (ChangeLine line : changeRequests.lines(changeRequestId)) {
      seen.putIfAbsent(line.targetId(), line.seenVersion());
    }
    List<Target> targets = new ArrayList<>();
    boolean stale = false;
    boolean approved = false;
    boolean draft = false;
    for (Map.Entry<UUID, Integer> entry : seen.entrySet()) {
      RecordAccess.Snapshot snapshot = records.find(entry.getKey(), null);
      targets.add(new Target(entry.getKey(), entry.getValue(), snapshot));
      if (snapshot == null || snapshot.trashed() || snapshot.latestVersion() != entry.getValue()) {
        stale = true;
        continue;
      }
      approved = approved || snapshot.approvedVersion() != null;
      draft = draft || snapshot.approvedVersion() == null;
    }
    List<ImpactFingerprint.Target> marks =
        targets.stream()
            .map(
                target -> new ImpactFingerprint.Target(target.recordId(), target.seenVersion() + 1))
            .toList();
    if (stale || (approved && draft) || !approved) {
      // 반영할 수 없거나 제안 반영(초안 대상)이면 재확인을 만들지 않는다 — 줄 없이 대상만 지문에 든다
      String effect = stale ? STALE : approved ? MIXED : DRAFTS;
      return new Computed(
          new Plan(ImpactFingerprint.of(List.of(), marks), effect, List.of(), 0),
          targets,
          List.of());
    }
    UUID organizationId = organizationOf(targets.get(0).recordId());
    Set<UUID> exclude = seen.keySet();
    List<Row> rows = new ArrayList<>();
    List<FirstLevelRow> found = new ArrayList<>();
    int sameRequest = 0;
    for (Target target : targets) {
      int version = target.seenVersion() + 1;
      List<UUID> others = exclude.stream().filter(id -> !id.equals(target.recordId())).toList();
      List<FirstLevelRow> level =
          mapper.firstLevel(organizationId, target.recordId(), version, others);
      found.addAll(level);
      rows.addAll(rows(level, version));
      sameRequest += mapper.sameRequestCount(organizationId, target.recordId(), version, others);
    }
    return new Computed(plan(rows, marks, sameRequest), targets, found);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Plan planForRecord(UUID recordId, int version) {
    UUID organizationId = organizationOf(recordId);
    List<Row> rows = rows(mapper.firstLevel(organizationId, recordId, version, List.of()), version);
    return plan(rows, List.of(new ImpactFingerprint.Target(recordId, version)), 0);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void open(UUID organizationId, Plan plan) {
    for (Row row : plan.rows()) {
      if (!row.alreadyOpen()) {
        mapper.insertRecheck(
            Ids.next(),
            organizationId,
            row.causeId(),
            row.causeVersion(),
            row.fromId(),
            row.fromVersion(),
            row.kind(),
            row.fromItem(),
            row.toItem());
      }
    }
  }

  /**
   * 함께 반영된 대상 사이의 옛 판 링크를 끊고 새 판으로 다시 잇는다 — 모든 대상을 쓴 뒤 같은 트랜잭션에서. 상대 판 = 상대의 새 판, 출발 판 = 칸 참조면 출발의
   * 새 판, 사람이 이은 링크면 옛 값 그대로.
   *
   * @param written 대상마다 새 판
   * @return 다시 이은 링크 수
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public int relink(UUID organizationId, Map<UUID, Integer> written) {
    if (written.size() < 2) {
      return 0;
    }
    int count = 0;
    for (SameRequestLink link : mapper.sameRequestLinks(organizationId, written.keySet())) {
      Integer toVersion = written.get(link.toId());
      if (toVersion == null || links.endForRelink(link.id()) != 1) {
        continue;
      }
      Integer fromVersion =
          link.fromField() != null ? written.get(link.fromId()) : link.fromVersion();
      links.insertRelinked(Ids.next(), link.id(), toVersion, fromVersion);
      count++;
    }
    return count;
  }

  private static List<Row> rows(List<FirstLevelRow> found, int version) {
    return found.stream()
        .map(row ->
            new Row(
                row.causeId(),
                version,
                row.fromId(),
                row.fromLatest(),
                row.kind(),
                row.fromItem(),
                row.toItem(),
                row.alreadyOpen()))
        .toList();
  }

  private static Plan plan(
      List<Row> rows, List<ImpactFingerprint.Target> targets, int sameRequest) {
    List<ImpactFingerprint.Line> lines =
        rows.stream().filter(row -> !row.alreadyOpen()).map(ImpactFingerprint::line).toList();
    // 1단계 줄이 하나도 없을 때만 「가리키는 링크 없음」 — 모두 이미 열린 줄이어도 1단계는 있다
    return new Plan(
        ImpactFingerprint.of(lines, targets),
        rows.isEmpty() ? NO_LINKS : CREATES,
        rows,
        sameRequest);
  }

  private UUID organizationOf(UUID recordId) {
    UUID organizationId = mapper.organizationOf(recordId);
    if (organizationId == null) {
      throw new IllegalStateException("기록의 조직을 읽지 못했다");
    }
    return organizationId;
  }
}
