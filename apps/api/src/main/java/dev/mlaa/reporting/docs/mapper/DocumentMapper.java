package dev.mlaa.reporting.docs.mapper;

import dev.mlaa.reporting.docs.domain.AreaLine;
import dev.mlaa.reporting.docs.domain.DecisionLine;
import dev.mlaa.reporting.docs.domain.ExportKindCount;
import dev.mlaa.reporting.docs.domain.ExportRow;
import dev.mlaa.reporting.docs.domain.LineRef;
import dev.mlaa.reporting.docs.domain.LinkedRecord;
import dev.mlaa.reporting.docs.domain.RecordLine;
import dev.mlaa.reporting.docs.domain.RecordText;
import dev.mlaa.reporting.docs.domain.RequirementLine;
import dev.mlaa.reporting.docs.domain.TraceCount;
import dev.mlaa.reporting.docs.domain.TraceLine;
import dev.mlaa.reporting.docs.domain.TraceRef;
import dev.mlaa.reporting.docs.domain.TraceSummary;
import dev.mlaa.reporting.docs.domain.WorkLine;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 문서 보기 — 지금 기록을 읽기만 한다(저장하는 것이 없다) */
@Mapper
public interface DocumentMapper {

  @Nullable String projectName(@Param("projectId") UUID projectId);

  /** 프로젝트의 묶음 기록(그 종류 · 번호 순) — 저장 상태는 그 칸의 값 */
  List<AreaLine> groups(
      @Param("projectId") UUID projectId,
      @Param("kind") String kind,
      @Param("statusField") @Nullable String statusField);

  /**
   * 프로젝트의 그 종류 기록(지금 판 · 번호 순) — 휴지통 · 보관된 것은 뺀다. 값을 머리 표에 두는 종류면 그 머리 표의 이름(headTable)과 칸 키 → 표의 칸
   * 대응(headColumns)을 주어 값을 값 묶음에 붙여 읽는다(이름은 종류 정의에서만 온다). 값 묶음에만 두는 종류면 둘 다 null
   */
  List<RecordLine> records(
      @Param("projectId") UUID projectId,
      @Param("kind") String kind,
      @Param("headTable") @Nullable String headTable,
      @Param("headColumns") @Nullable Map<String, String> headColumns);

  /** 프로젝트 색인의 컬럼 줄(지금 판 · 색인 안 차례) — 휴지통 · 보관된 색인은 뺀다 */
  List<LineRef> indexColumns(@Param("projectId") UUID projectId);

  /** 프로젝트 테이블 제약(기본 키 · 유일 키 · CHECK)의 컬럼 줄(지금 판 · 제약 안 차례) — 휴지통 · 보관된 제약은 뺀다 */
  List<LineRef> constraintColumns(@Param("projectId") UUID projectId);

  /** 프로젝트의 그 종류들 기록(지금 판 · 설명까지 · 번호 순) — 휴지통 · 보관된 것은 뺀다 */
  List<RecordText> recordTexts(
      @Param("projectId") UUID projectId, @Param("kinds") List<String> kinds);

  /** 아키텍처 기록(요소 · 관계 · 시나리오 · 제약)과 끊기지 않은 링크로 이어진 결정 · 위험 · 기술 부채 — 두 끝 모두 휴지통 밖 */
  List<LinkedRecord> architectureLinks(@Param("projectId") UUID projectId);

  /** 프로젝트의 결정(번호 순) — 휴지통의 것은 뺀다. 보이는 상태 · 대체 표시 · 조항 · 대체 · 보완 관계를 함께 읽는다 */
  List<DecisionLine> decisions(@Param("projectId") UUID projectId);

  /** 프로젝트의 요구(번호 순) — 휴지통 · 보관된 것은 뺀다 */
  List<RequirementLine> requirements(@Param("projectId") UUID projectId);

  /** 프로젝트의 작업(계층 번호 순) — 휴지통 · 보관된 것은 뺀다 */
  List<WorkLine> works(@Param("projectId") UUID projectId);

  /**
   * 요구사항 추적표의 요구 줄 한 쪽 — 요구 목록의 기본 범위(휴지통 · 폐기 뺌)와 같다. 기능 영역 하나(areaId) 또는 기능 영역이 없는
   * 요구(unassigned)로 좁힌다. 번호는 사람이 읽는 차례로.
   */
  List<TraceLine> traceLines(
      @Param("projectId") UUID projectId,
      @Param("areaId") @Nullable UUID areaId,
      @Param("unassigned") boolean unassigned,
      @Param("limit") int limit,
      @Param("offset") long offset);

  /** 기능 영역마다 추적표 요구 수 — 기능 영역이 없는 요구는 영역 ID가 빈 줄 */
  List<TraceCount> traceCounts(@Param("projectId") UUID projectId);

  /** 추적표 요약의 셈(쪽과 무관) */
  TraceSummary traceSummary(@Param("projectId") UUID projectId);

  /** 요구 줄들에서 나가는 살아 있는 링크(상대가 요구일 때) */
  List<TraceRef> traceRefs(@Param("ids") List<UUID> ids);

  /** 프로젝트 전체 내보내기 — 기록 종류마다 휴지통 밖 · 안 건수(영구 삭제 제외, 종류 이름 순) */
  List<ExportKindCount> exportKindCounts(@Param("projectId") UUID projectId);

  /** 프로젝트 전체 내보내기 — 기록 밖 구역(추적 링크 · 작업 의존 · 변경 요청 · 담당 · 기준선 · 기준선 구성 · 재확인 대상)의 건수 */
  int exportCount(@Param("section") String section, @Param("projectId") UUID projectId);

  /** 그 구역의 줄을 열쇠 순으로 한 쪽 — after 뒤의 limit 줄. 두 끝이 모두 이 프로젝트 안인 줄만 */
  List<ExportRow> exportRows(
      @Param("section") String section,
      @Param("projectId") UUID projectId,
      @Param("after") @Nullable String after,
      @Param("limit") int limit);
}
