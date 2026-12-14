package dev.mlaa.foundation.changerequest.mapper;

import dev.mlaa.foundation.changerequest.domain.RecheckMark;
import dev.mlaa.foundation.changerequest.domain.TraceLinkRow;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 추적 링크 — 잇기 · 끊기(지우지 않고 끊은 때를 적는다) · 읽기 */
@Mapper
public interface TraceLinkMapper {

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("fromId") UUID fromId,
      @Param("toId") UUID toId,
      @Param("toVersion") int toVersion,
      @Param("kind") String kind,
      @Param("toClause") @Nullable String toClause,
      @Param("reason") @Nullable String reason,
      @Param("fromField") @Nullable String fromField,
      @Param("fromVersion") @Nullable Integer fromVersion);

  /** 끊지 않은 같은 연결(사람이 이은 것)이 있는가 */
  boolean openExists(
      @Param("fromId") UUID fromId, @Param("toId") UUID toId, @Param("kind") String kind);

  /** 끊는다 — 사람이 이은, 아직 끊지 않은 연결만. 끊은 시각(끊지 못했으면 null) */
  @Nullable OffsetDateTime end(@Param("id") UUID id);

  /** 그 기록의 칸 참조 연결 가운데, 이번 버전이 가리키지 않는 것을 끊는다 */
  int endFieldReferences(@Param("fromId") UUID fromId, @Param("keep") List<String> keep);

  /** 그 칸이 그 기록을 그 종류로 가리키는, 끊지 않은 연결이 있는가 */
  boolean fieldReferenceExists(
      @Param("fromId") UUID fromId,
      @Param("field") String field,
      @Param("toId") UUID toId,
      @Param("kind") String kind);

  /** 기록의 지금 버전 */
  @Nullable Integer latestVersion(@Param("recordId") UUID recordId);

  /**
   * 링크가 가리킬 기록을 트랜잭션이 끝날 때까지 공유 잠금 — 그 기록을 고치는 쓰기(배타 잠금)와는 겹치지 않고 링크 잇기끼리는 막지 않는다. 없는 기록이면 아무것도 잠그지
   * 않는다.
   */
  @Nullable Integer lockShared(@Param("recordId") UUID recordId);

  @Nullable TraceLinkRow find(@Param("id") UUID id);

  /** 그 기록에서 나가는 연결(incoming 거짓) 또는 그 기록으로 들어오는 연결(참) */
  List<TraceLinkRow> ofRecord(
      @Param("recordId") UUID recordId,
      @Param("incoming") boolean incoming,
      @Param("withEnded") boolean withEnded);

  /** 그 기록이 원인이거나 영향받는 재확인 대상 — 열린 것이 먼저, 그 안은 최근 것이 먼저 */
  List<RecheckMark> rechecks(@Param("recordId") UUID recordId);

  /** 그 기록의 지금 상위(끊지 않은 상위 링크의 상대). 없으면 null */
  @Nullable UUID currentParent(@Param("recordId") UUID recordId);

  /** 그 기록의 지금 상위 링크를 끊는다 — 끊은 줄 수 */
  int endParent(@Param("recordId") UUID recordId);

  /**
   * 다시 잇기 — 끊지 않은 링크를 끊고, 같은 종류 · 칸 · 줄 · 조항 · 이유로 상대 판(과 출발 판)만 바꾼 새 링크를 넣는다. 같은 변경 요청으로 함께 반영된 기록
   * 사이에서만 쓴다. 끊은 줄 수
   */
  int endForRelink(@Param("id") UUID id);

  void insertRelinked(
      @Param("id") UUID id,
      @Param("previousId") UUID previousId,
      @Param("toVersion") int toVersion,
      @Param("fromVersion") @Nullable Integer fromVersion);
}
