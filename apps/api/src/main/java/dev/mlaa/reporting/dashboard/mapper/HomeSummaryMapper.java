package dev.mlaa.reporting.dashboard.mapper;

import dev.mlaa.reporting.dashboard.domain.AgeRow;
import dev.mlaa.reporting.dashboard.domain.OpenCountRow;
import dev.mlaa.reporting.dashboard.domain.PendingRow;
import dev.mlaa.reporting.dashboard.domain.ProjectRef;
import dev.mlaa.reporting.dashboard.domain.WorkCountRow;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 홈 요약 — 볼 수 있는 프로젝트 전체를 프로젝트 수와 상관없이 정해진 번의 조회로 묶어 센다(읽기만 한다).
 *
 * <p>볼 수 있는 프로젝트는 프로젝트 목록과 같은 규칙(내용 보기 행위)이고, 처리할 수 있음은 승인 · 닫기 행위의 판정 조건과 같다.
 */
@Mapper
public interface HomeSummaryMapper {

  /** 조직의 승인 규칙 — 내가 올린 것을 내가 승인할 수 있는가 */
  boolean selfApprovalAllowed(@Param("organizationId") UUID organizationId);

  /** 볼 수 있는 프로젝트의 한 쪽(이름 순) */
  List<ProjectRef> projects(
      @Param("accountId") UUID accountId, @Param("limit") int limit, @Param("offset") long offset);

  /** 볼 수 있는 프로젝트 수 */
  int projectTotal(@Param("accountId") UUID accountId);

  /** 볼 수 있는 모든 프로젝트의 작업 상태별 수 */
  List<WorkCountRow> workCounts(@Param("accountId") UUID accountId);

  /** 볼 수 있는 모든 프로젝트의 열린 일 종류별 수 */
  List<OpenCountRow> openCounts(
      @Param("accountId") UUID accountId,
      @Param("selfApproval") boolean selfApproval,
      @Param("today") LocalDate today);

  /** 내가 처리할 일의 묵은 기간별 수 */
  List<AgeRow> ages(
      @Param("accountId") UUID accountId,
      @Param("selfApproval") boolean selfApproval,
      @Param("today") LocalDate today);

  /** 내가 처리할 일 가운데 오래된 것부터 */
  List<PendingRow> pendingTop(
      @Param("accountId") UUID accountId,
      @Param("selfApproval") boolean selfApproval,
      @Param("today") LocalDate today,
      @Param("limit") int limit);
}
