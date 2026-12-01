package dev.mlaa.foundation.changerequest.mapper;

import dev.mlaa.foundation.changerequest.domain.FirstLevelRow;
import dev.mlaa.foundation.changerequest.domain.RecordBrief;
import dev.mlaa.foundation.changerequest.domain.SameRequestLink;
import dev.mlaa.foundation.changerequest.domain.WalkRow;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 승인 전 영향 — 1단계 계산 · 같은 요청 대상 사이 링크 · 재확인 넣기 */
@Mapper
public interface ImpactPreviewMapper {

  /** 기록의 조직 */
  @Nullable UUID organizationOf(@Param("recordId") UUID recordId);

  /**
   * 그 기록이 새 판(version)이 되면 재확인 대상이 될 줄 — 들어오는 끊지 않은 링크 가운데 옛 판을 가리키는 것. 휴지통 · 영구 삭제된 출발 기록, 자기 자신,
   * 같은 요청의 다른 대상(exclude)은 뺀다. 이미 열린 같은 재확인이 있는 줄은 빼지 않고 표지를 단다
   */
  List<FirstLevelRow> firstLevel(
      @Param("organizationId") UUID organizationId,
      @Param("recordId") UUID recordId,
      @Param("version") int version,
      @Param("exclude") Collection<UUID> exclude);

  /** 위 조건에서 출발이 같은 요청의 다른 대상(exclude)인 줄 수 */
  int sameRequestCount(
      @Param("organizationId") UUID organizationId,
      @Param("recordId") UUID recordId,
      @Param("version") int version,
      @Param("exclude") Collection<UUID> exclude);

  /** 대상끼리 잇는 끊지 않은 링크 가운데 상대의 지금 판보다 옛 판을 가리키는 것 */
  List<SameRequestLink> sameRequestLinks(
      @Param("organizationId") UUID organizationId, @Param("targets") Collection<UUID> targets);

  /** 재확인 대상을 넣는다 — 같은 원인 · 영향 기록 · 종류 · 출발 줄 · 상대 줄의 열린 재확인이 있으면 넣지 않는다. 넣은 줄 수 */
  int insertRecheck(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("causeId") UUID causeId,
      @Param("causeVersion") int causeVersion,
      @Param("targetId") UUID targetId,
      @Param("targetVersion") int targetVersion,
      @Param("viaKind") String viaKind,
      @Param("targetItem") @Nullable String targetItem,
      @Param("causeItem") @Nullable String causeItem);

  /** 보일 기록 줄(지금 판) — 영구 삭제된 기록은 뺀다 */
  List<RecordBrief> records(@Param("ids") Collection<UUID> ids);

  /**
   * 그 뒤 후보 걷기 — 1단계 기록(깊이 1)에서 들어오는 끊지 않은 링크를 거슬러 깊이 상한까지. 모든 종류 · 판 조건 없음, 휴지통 · 영구 삭제 출발은 뺀다.
   * 기록마다 가장 얕은 깊이
   */
  List<WalkRow> walk(
      @Param("organizationId") UUID organizationId,
      @Param("seeds") Collection<UUID> seeds,
      @Param("maxDepth") int maxDepth);

  /** 그 기록들을 가리키는 끊지 않은 링크 가운데 이미 본 기록(known) 밖에서 오는 것이 있는가 — 상한 너머 */
  boolean beyond(
      @Param("organizationId") UUID organizationId,
      @Param("frontier") Collection<UUID> frontier,
      @Param("known") Collection<UUID> known);
}
