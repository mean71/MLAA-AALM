package dev.mlaa.foundation.audit.mapper;

import dev.mlaa.foundation.audit.domain.ToolCallRow;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 에이전트 접근 기록 — 넣기와 창 읽기만 */
@Mapper
public interface ToolCallMapper {

  /** 접근 기록 한 줄과 돌려준 기록 줄들을 한 문장으로 */
  void insert(
      @Param("organizationId") UUID organizationId,
      @Param("id") UUID id,
      @Param("connectionId") UUID connectionId,
      @Param("requestId") String requestId,
      @Param("tool") String tool,
      @Param("actionId") String actionId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("targetVersion") @Nullable Integer targetVersion,
      @Param("at") OffsetDateTime at,
      @Param("result") String result,
      @Param("returnedIds") List<UUID> returnedIds,
      @Param("returnedVersions") List<Integer> returnedVersions);

  List<ToolCallRow> since(
      @Param("organizationId") UUID organizationId, @Param("since") OffsetDateTime since);
}
