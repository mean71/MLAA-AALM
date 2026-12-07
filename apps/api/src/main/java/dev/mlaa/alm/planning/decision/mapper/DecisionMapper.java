package dev.mlaa.alm.planning.decision.mapper;

import dev.mlaa.alm.planning.decision.domain.DecisionQuery;
import dev.mlaa.alm.planning.decision.domain.DecisionRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 결정 목록 — 지금 판과, 저장하지 않는 값(보이는 상태 · 대체 표시 · 이어진 기록)을 조회 때 계산한다 */
@Mapper
public interface DecisionMapper {

  /** 이 조직에 그 프로젝트가 있는가 */
  boolean projectExists(@Param("projectId") UUID projectId);

  List<DecisionRow> decisions(
      @Param("projectId") UUID projectId,
      @Param("query") DecisionQuery query,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countDecisions(@Param("projectId") UUID projectId, @Param("query") DecisionQuery query);
}
