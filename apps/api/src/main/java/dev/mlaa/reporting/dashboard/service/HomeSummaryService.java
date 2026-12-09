package dev.mlaa.reporting.dashboard.service;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.reporting.dashboard.domain.AgeRow;
import dev.mlaa.reporting.dashboard.domain.OpenCountRow;
import dev.mlaa.reporting.dashboard.domain.PendingRow;
import dev.mlaa.reporting.dashboard.domain.ProjectRef;
import dev.mlaa.reporting.dashboard.domain.WorkCountRow;
import dev.mlaa.reporting.dashboard.dto.HomeSummaryDtos.HomeSummary;
import dev.mlaa.reporting.dashboard.dto.HomeSummaryDtos.OpenCount;
import dev.mlaa.reporting.dashboard.dto.HomeSummaryDtos.Pending;
import dev.mlaa.reporting.dashboard.dto.HomeSummaryDtos.PendingItem;
import dev.mlaa.reporting.dashboard.dto.HomeSummaryDtos.ProjectSummary;
import dev.mlaa.reporting.dashboard.dto.HomeSummaryDtos.Totals;
import dev.mlaa.reporting.dashboard.mapper.HomeSummaryMapper;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 홈 요약 — 로그인한 사람이 볼 수 있는 프로젝트를 묶어, 프로젝트마다 작업 상태 · 열린 일을 세고 내가 처리할 일을 모은다. 읽기만 한다.
 *
 * <p>조회는 프로젝트 수와 상관없이 정해진 번(일곱 번)이다. 프로젝트 목록이 주는 볼 수 있는 프로젝트의 규칙과 같고, 볼 수 없는 프로젝트는 줄 · 수 어디에도 들지
 * 않는다.
 */
@Service
public class HomeSummaryService {

  /** 작업 상태 — 작업 목록의 보이는 상태와 같다(차례는 문제가 되는 것이 앞) */
  static final List<String> WORK_STATUSES =
      List.of("차단", "사람 답변 대기", "승인 필요", "재확인 필요", "진행 중", "다음 예정", "준비 안 됨", "완료");

  static final List<String> OPEN_KINDS = List.of("변경 요청", "결정 제안", "재확인 대상");
  static final List<String> AGES = List.of("오늘", "1~3일", "4~7일", "7일 넘음");
  private static final int TOP = 8;
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

  private final HomeSummaryMapper mapper;
  private final DbScope scope;
  private final Clock clock;

  HomeSummaryService(HomeSummaryMapper mapper, DbScope scope, Clock clock) {
    this.mapper = mapper;
    this.scope = scope;
    this.clock = clock;
  }

  /** 홈 요약(계약: get_me_home_summary) */
  @Transactional(readOnly = true)
  public HomeSummary summary(CurrentAccount current, int page, int size) {
    scope.organization(current.organizationId());
    ListConditions paging = ListConditions.of(null, null, null, null, page, size, Set.of());
    UUID account = current.accountId();
    LocalDate today = LocalDate.now(clock.withZone(SERVICE_ZONE));
    boolean selfApproval = mapper.selfApprovalAllowed(current.organizationId());

    List<ProjectRef> projects = mapper.projects(account, paging.size(), paging.offset());
    int total = mapper.projectTotal(account);

    Map<UUID, Map<String, Integer>> work = new HashMap<>();
    Map<String, Integer> workTotals = zero(WORK_STATUSES);
    for (WorkCountRow row : mapper.workCounts(account)) {
      work.computeIfAbsent(row.projectId(), id -> zero(WORK_STATUSES))
          .merge(row.status(), row.n(), Integer::sum);
      workTotals.merge(row.status(), row.n(), Integer::sum);
    }
    Map<UUID, Map<String, int[]>> open = new HashMap<>();
    int[][] openTotals = new int[OPEN_KINDS.size()][2];
    for (OpenCountRow row : mapper.openCounts(account, selfApproval, today)) {
      open.computeIfAbsent(row.projectId(), id -> new HashMap<>())
          .put(row.kind(), new int[] {row.total(), row.mine()});
      int index = OPEN_KINDS.indexOf(row.kind());
      if (index >= 0) {
        openTotals[index][0] += row.total();
        openTotals[index][1] += row.mine();
      }
    }
    Map<String, OpenCount> totalOpen = new LinkedHashMap<>();
    int mineTotal = 0;
    for (int i = 0; i < OPEN_KINDS.size(); i++) {
      totalOpen.put(OPEN_KINDS.get(i), new OpenCount(openTotals[i][0], openTotals[i][1]));
      mineTotal += openTotals[i][1];
    }

    List<ProjectSummary> items =
        projects.stream()
            .map(project -> {
              Map<String, OpenCount> counts = new LinkedHashMap<>();
              Map<String, int[]> mine = open.getOrDefault(project.id(), Map.of());
              for (String kind : OPEN_KINDS) {
                int[] pair = mine.getOrDefault(kind, new int[] {0, 0});
                counts.put(kind, new OpenCount(pair[0], pair[1]));
              }
              return new ProjectSummary(
                  project.id(),
                  project.name(),
                  project.archived(),
                  work.getOrDefault(project.id(), zero(WORK_STATUSES)),
                  counts);
            })
            .toList();

    Map<String, Integer> ages = zero(AGES);
    for (AgeRow row : mapper.ages(account, selfApproval, today)) {
      ages.merge(row.bucket(), row.n(), Integer::sum);
    }
    List<PendingItem> top =
        mapper.pendingTop(account, selfApproval, today, TOP).stream().map(this::item).toList();
    return new HomeSummary(
        items,
        total,
        paging.page(),
        paging.size(),
        new Totals(workTotals, totalOpen),
        new Pending(mineTotal, ages, top));
  }

  private PendingItem item(PendingRow row) {
    return new PendingItem(
        row.kind(),
        row.projectId(),
        row.projectName(),
        row.refId(),
        row.title() == null ? row.kind() : row.title(),
        row.at());
  }

  private static Map<String, Integer> zero(List<String> keys) {
    Map<String, Integer> map = new LinkedHashMap<>();
    keys.forEach(key -> map.put(key, 0));
    return map;
  }
}
