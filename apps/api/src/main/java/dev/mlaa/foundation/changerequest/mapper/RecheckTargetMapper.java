package dev.mlaa.foundation.changerequest.mapper;

import dev.mlaa.foundation.changerequest.domain.RecheckTargetRow;
import dev.mlaa.global.common.ListConditions;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 재확인 대상 — 프로젝트 목록(만들기는 영향 미리보기 매퍼) */
@Mapper
public interface RecheckTargetMapper {

  boolean projectExists(@Param("projectId") UUID projectId);

  /** 프로젝트의 재확인 대상 한 쪽 — 해결 유형을 고르지 않으면 열린 것만 */
  List<RecheckTargetRow> list(
      @Param("projectId") UUID projectId,
      @Param("causeId") @Nullable UUID causeId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("close") @Nullable String close,
      @Param("conditions") ListConditions conditions);

  /** 같은 조건의 전체 수 */
  int count(
      @Param("projectId") UUID projectId,
      @Param("causeId") @Nullable UUID causeId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("close") @Nullable String close,
      @Param("conditions") ListConditions conditions);
}
