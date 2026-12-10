package dev.mlaa.alm.planning.decision.mapper;

import dev.mlaa.alm.planning.decision.domain.DecisionRequestRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 결정 요청 — 지금 버전의 읽기(상태 · 묶음 종류는 조회 때 계산)와 답 넣기 */
@Mapper
public interface DecisionRequestMapper {

  List<DecisionRequestRow> requests(
      @Param("projectId") UUID projectId,
      @Param("status") @Nullable String status,
      @Param("blocksId") @Nullable UUID blocksId,
      @Param("search") @Nullable String search,
      @Param("category") @Nullable String category,
      @Param("type") @Nullable String type,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countRequests(
      @Param("projectId") UUID projectId,
      @Param("status") @Nullable String status,
      @Param("blocksId") @Nullable UUID blocksId,
      @Param("search") @Nullable String search,
      @Param("category") @Nullable String category,
      @Param("type") @Nullable String type);

  /** 휴지통 · 영구 삭제가 아닌 결정 요청 하나의 지금 버전(프로젝트를 가리지 않는다 — 부르는 쪽이 본다) */
  @Nullable DecisionRequestRow request(@Param("id") UUID id);

  @Nullable UUID projectOf(@Param("id") UUID id);

  /** 답을 넣는 동안 그 기록의 버전이 바뀌지 않게 잠근다 */
  @Nullable UUID lock(@Param("id") UUID id);

  void insertBatch(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("linkId") UUID linkId,
      @Param("sessionId") UUID sessionId);

  void insertAnswer(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("batchId") UUID batchId,
      @Param("itemId") UUID itemId,
      @Param("itemVersion") int itemVersion,
      @Param("choice") String choice,
      @Param("utterance") @Nullable String utterance);
}
