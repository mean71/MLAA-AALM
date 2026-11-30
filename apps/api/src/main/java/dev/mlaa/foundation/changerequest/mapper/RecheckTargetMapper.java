package dev.mlaa.foundation.changerequest.mapper;

import dev.mlaa.foundation.changerequest.domain.RecheckTargetRow;
import dev.mlaa.foundation.changerequest.domain.StaleReference;
import dev.mlaa.global.common.ListConditions;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 재확인 대상 — 만들기와 프로젝트 목록 */
@Mapper
public interface RecheckTargetMapper {

  /** 새 버전보다 옛 버전을 가리키는 열린 링크 가운데 같은 링크의 열린 재확인 대상이 아직 없는 것 */
  List<StaleReference> staleReferences(
      @Param("recordId") UUID recordId, @Param("version") int version);

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("causeId") UUID causeId,
      @Param("causeVersion") int causeVersion,
      @Param("targetId") UUID targetId,
      @Param("targetVersion") int targetVersion,
      @Param("viaKind") String viaKind,
      @Param("targetItem") @Nullable String targetItem,
      @Param("causeItem") @Nullable String causeItem);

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
