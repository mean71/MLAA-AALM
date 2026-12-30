package dev.mlaa.alm.planning.requirement.mapper;

import dev.mlaa.alm.planning.requirement.domain.RequirementExtra;
import dev.mlaa.alm.planning.requirement.domain.RequirementQuery;
import dev.mlaa.foundation.records.domain.RecordRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 요구 · 기능 영역 목록 — 고르는 조건 · 정렬은 여기서, 기록 머리 줄(열 · FROM · 결과 대응)은 기록 엔진 매퍼의 조각으로 함께 읽는다. 받은 줄은
 * RecordAccess.views에 넘긴다
 */
@Mapper
public interface RequirementMapper {

  List<RecordRow> requirements(
      @Param("projectId") UUID projectId,
      @Param("query") RequirementQuery query,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countRequirements(@Param("projectId") UUID projectId, @Param("query") RequirementQuery query);

  /** 프로젝트의 기능 영역(요구사항 문서) — 휴지통 · 영구 삭제 빼고, 지금 판 */
  List<RecordRow> areas(@Param("projectId") UUID projectId);

  /** 영역마다 그 영역을 가리키는 요구 수(휴지통 · 영구 삭제 빼고, 지금 판) — 「영역 ID:수」 */
  List<String> requirementCounts(@Param("projectId") UUID projectId);

  /** 요구 목록 줄의 계산 재료 — 지금 상위와 수용 기준 줄의 가장 높은 중요도 */
  List<RequirementExtra> requirementExtras(@Param("ids") List<UUID> ids);
}
