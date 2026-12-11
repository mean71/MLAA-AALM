package dev.mlaa.alm.planning.work.mapper;

import dev.mlaa.alm.planning.work.domain.DependencyEdge;
import dev.mlaa.alm.planning.work.domain.DependencyRow;
import dev.mlaa.alm.planning.work.domain.NextWorkRow;
import dev.mlaa.alm.planning.work.domain.PredecessorRow;
import dev.mlaa.alm.planning.work.domain.WorkItemRow;
import dev.mlaa.alm.planning.work.domain.WorkLatest;
import dev.mlaa.alm.planning.work.domain.WorkLinkRow;
import dev.mlaa.alm.planning.work.domain.WorkNode;
import dev.mlaa.alm.planning.work.domain.WorkQuery;
import dev.mlaa.alm.planning.work.domain.WorkWait;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/**
 * 작업(WBS 요소)과 의존 — 작업의 값은 기록 엔진의 버전에 있고, 여기서는 계층 번호 · 보이는 상태 · 다음 작업을 읽을 때 계산한다(저장하지 않는다). 휴지통에 있는
 * 작업은 어느 계산에도 들지 않는다.
 */
@Mapper
public interface WorkMapper {

  /** 프로젝트 이름(없거나 다른 조직이면 null) */
  @Nullable String projectName(@Param("projectId") UUID projectId);

  /** 작업 목록 한 쪽 */
  List<WorkItemRow> items(@Param("q") WorkQuery query);

  /** 조건에 맞는 작업 수 */
  int count(@Param("q") WorkQuery query);

  /** 작업 하나(목록과 같은 계산) — 없으면 null */
  @Nullable WorkItemRow item(
      @Param("projectId") UUID projectId, @Param("id") UUID id, @Param("today") LocalDate today);

  /** 여러 작업의 앞 작업(끊지 않은 의존) — 앞 작업의 WBS 번호와 함께 */
  List<PredecessorRow> predecessors(
      @Param("projectId") UUID projectId, @Param("ids") Collection<UUID> ids);

  /** 여러 작업에 이어진 요구(끊지 않은 요구–WBS 연결) */
  List<WorkLinkRow> links(@Param("ids") Collection<UUID> ids);

  /** 작업 하나의 의존 — 이 작업이 뒤이거나 앞인 것 */
  List<DependencyRow> dependencies(
      @Param("projectId") UUID projectId,
      @Param("id") UUID id,
      @Param("includeEnded") boolean includeEnded,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countDependencies(
      @Param("projectId") UUID projectId,
      @Param("id") UUID id,
      @Param("includeEnded") boolean includeEnded);

  /** 이 작업을 막는 결정 요청 가운데 사람의 답을 기다리는 것 */
  List<WorkWait> awaitingRequests(@Param("id") UUID id, @Param("limit") int limit);

  /** 끝나지 않은 앞 작업(번호 순, 몇 건만) */
  List<WorkWait> waiting(
      @Param("projectId") UUID projectId, @Param("id") UUID id, @Param("limit") int limit);

  /** 다음 작업 한 쪽 — 연결된 요구의 우선순위 순, 같으면 WBS 번호 순 */
  List<NextWorkRow> nextWork(
      @Param("projectId") UUID projectId, @Param("limit") int limit, @Param("offset") long offset);

  int countNextWork(@Param("projectId") UUID projectId);

  // ---------------------------------------------------------------- 계층 검사

  /** 작업 하나의 지금 계층 단계와 상위(휴지통이면 null) */
  @Nullable WorkNode node(@Param("projectId") UUID projectId, @Param("id") UUID id);

  /** 그 작업에서 위로 올라가며 만나는 작업들(자기 자신 포함) */
  List<UUID> ancestors(@Param("projectId") UUID projectId, @Param("id") UUID id);

  /** 그 작업 바로 아래에 살아 있는 작업이 있는가 */
  boolean hasChildren(@Param("projectId") UUID projectId, @Param("id") UUID id);

  /** 그 작업 코드를 같은 프로젝트의 다른 살아 있는 작업이 쓰고 있는가 */
  boolean codeTaken(
      @Param("projectId") UUID projectId,
      @Param("code") String code,
      @Param("exceptId") @Nullable UUID exceptId);

  /** 작업의 지금 버전에서 쓰기 검사가 견주는 값(없으면 null) */
  @Nullable WorkLatest latest(@Param("id") UUID id);

  // ---------------------------------------------------------------- 의존 쓰기

  /** 끊지 않은 같은 의존이 있는가 */
  boolean dependencyExists(
      @Param("afterId") UUID afterId, @Param("beforeId") UUID beforeId, @Param("kind") String kind);

  /** from이 (끊지 않은 의존을 따라) 기다리는 작업들 가운데 target이 있는가 */
  boolean waitsFor(@Param("from") UUID from, @Param("target") UUID target);

  void insertDependency(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("afterId") UUID afterId,
      @Param("beforeId") UUID beforeId,
      @Param("beforeVersion") int beforeVersion,
      @Param("kind") String kind);

  @Nullable DependencyEdge dependency(@Param("id") UUID id);

  /** 끊은 시각을 적는다 — 이미 끊었으면 null */
  @Nullable OffsetDateTime endDependency(@Param("id") UUID id);
}
