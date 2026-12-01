package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.changerequest.domain.ChangeLine;
import dev.mlaa.foundation.changerequest.domain.FirstLevelRow;
import dev.mlaa.foundation.changerequest.domain.ImpactFingerprint;
import dev.mlaa.foundation.changerequest.domain.SameRequestLink;
import dev.mlaa.foundation.changerequest.mapper.ChangeRequestMapper;
import dev.mlaa.foundation.changerequest.mapper.ImpactPreviewMapper;
import dev.mlaa.foundation.changerequest.mapper.TraceLinkMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.port.ImpactPreviewPort;
import java.util.ArrayList;
import java.util.LinkedHashMap;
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

  private final ImpactPreviewMapper mapper;
  private final ChangeRequestMapper changeRequests;
  private final TraceLinkMapper links;
  private final RecordAccess records;

  ImpactPreviewService(
      ImpactPreviewMapper mapper,
      ChangeRequestMapper changeRequests,
      TraceLinkMapper links,
      @Lazy RecordAccess records) {
    this.mapper = mapper;
    this.changeRequests = changeRequests;
    this.links = links;
    this.records = records;
  }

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
