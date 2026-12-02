package dev.mlaa.foundation.changerequest.mapper;

import dev.mlaa.foundation.changerequest.domain.RecheckStateCount;
import dev.mlaa.foundation.changerequest.domain.RecheckTargetListRow;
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

  /** 프로젝트의 재확인 대상 한 쪽 — 해결 유형을 고르지 않으면 열린 것만(닫힌 것 포함이면 상태로 거르지 않음). 두 기록의 이름을 함께 */
  List<RecheckTargetListRow> list(
      @Param("projectId") UUID projectId,
      @Param("causeId") @Nullable UUID causeId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("close") @Nullable String close,
      @Param("includeClosed") boolean includeClosed,
      @Param("conditions") ListConditions conditions);

  /** 상태 조건을 뺀 같은 조건에서 상태(열림 · 해결 유형)마다의 수 */
  List<RecheckStateCount> stateCounts(
      @Param("projectId") UUID projectId,
      @Param("causeId") @Nullable UUID causeId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("conditions") ListConditions conditions);

  /** 재확인 대상 한 줄(조직 경계 안). 없으면 null */
  @Nullable RecheckTargetRow findOne(@Param("id") UUID id);

  /** 같은 줄을 잠가 읽는다 — 영향받은 기록을 잠근 뒤에 부른다 */
  @Nullable RecheckTargetRow lockOne(@Param("id") UUID id);

  /** 그 기록의 그 버전이 있는가 */
  boolean versionExists(@Param("recordId") UUID recordId, @Param("version") int version);

  /** 그 변경 요청이 그 기록을 대상으로 하는가 */
  boolean changeRequestTargets(
      @Param("changeRequestId") UUID changeRequestId, @Param("recordId") UUID recordId);

  /** 열린 줄만 닫는다 — 닫은 줄 수(0이면 그 사이 닫힘) */
  int close(
      @Param("id") UUID id,
      @Param("close") String close,
      @Param("reason") @Nullable String reason,
      @Param("fixVersion") @Nullable Integer fixVersion,
      @Param("fixChangeRequest") @Nullable UUID fixChangeRequest,
      @Param("by") UUID by);

  /** 그 재확인을 낳은 끊지 않은 링크 — 영향받은 기록 → 원인 기록, 같은 종류 · 같은 출발 줄, 원인의 지금 버전보다 옛 버전을 가리킴 */
  List<UUID> staleLinks(
      @Param("targetId") UUID targetId,
      @Param("causeId") UUID causeId,
      @Param("viaKind") String viaKind,
      @Param("targetItem") @Nullable String targetItem,
      @Param("causeVersion") int causeVersion);

  /** 링크를 끊고 같은 출발 · 상대 · 종류 · 칸 · 줄로 상대의 지금 버전을 가리키는 새 줄을 만든다 — 새 줄 수 */
  int relink(
      @Param("oldId") UUID oldId,
      @Param("newId") UUID newId,
      @Param("toVersion") int toVersion,
      @Param("fromVersion") int fromVersion);

  /** 같은 조건의 전체 수 */
  int count(
      @Param("projectId") UUID projectId,
      @Param("causeId") @Nullable UUID causeId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("close") @Nullable String close,
      @Param("includeClosed") boolean includeClosed,
      @Param("conditions") ListConditions conditions);
}
