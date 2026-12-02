package dev.mlaa.foundation.records.mapper;

import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.domain.RequirementExtra;
import dev.mlaa.foundation.records.domain.RequirementQuery;
import dev.mlaa.foundation.records.domain.VersionRow;
import dev.mlaa.global.common.ListConditions;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 기록 · 버전 · 종류 규칙(딸린 줄은 줄 표 매퍼) */
@Mapper
public interface RecordMapper {

  /** 이 조직에 그 프로젝트가 있는가(다른 조직의 프로젝트는 보이지 않는다) */
  boolean projectExists(@Param("projectId") UUID projectId);

  @Nullable KindRule kindRule(@Param("projectId") UUID projectId, @Param("kind") String kind);

  /** 종류 규칙 한 줄을 넣는다 — 이미 있으면 그대로 */
  void insertKindRule(
      @Param("projectId") UUID projectId,
      @Param("organizationId") UUID organizationId,
      @Param("kind") String kind,
      @Param("prefix") String prefix,
      @Param("digits") int digits,
      @Param("approvable") boolean approvable,
      @Param("action") String action);

  /** 번호 발급 줄을 넣는다 — 이미 있으면 그대로 */
  void insertCounter(
      @Param("projectId") UUID projectId,
      @Param("organizationId") UUID organizationId,
      @Param("kind") String kind);

  /** 마지막으로 바뀐 차례대로 기록(종류 무관) */
  List<RecordAccess.LastChange> lastChanges(
      @Param("projectId") UUID projectId,
      @Param("kind") @Nullable String kind,
      @Param("after") java.time.@Nullable OffsetDateTime after,
      @Param("limit") int limit);

  /** 번호 하나를 받아 간다(그 종류의 다음 번호를 올린다) */
  @Nullable Integer takeNumber(@Param("projectId") UUID projectId, @Param("kind") String kind);

  /** 어느 조직의 것이든 그 ID의 기록이 있는가(수만 돌려주는 조회 — 있는지만 본다) */
  boolean idTaken(@Param("id") UUID id);

  void insertRecord(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("kind") String kind,
      @Param("projectId") UUID projectId,
      @Param("no") String no);

  /** 기록 줄을 잠그고 다음 줄 ID를 읽는다 */
  @Nullable Integer lineSeqForUpdate(@Param("id") UUID id);

  void setLineSeq(@Param("id") UUID id, @Param("lineSeq") int lineSeq);

  void insertVersion(
      @Param("id") UUID id,
      @Param("version") int version,
      @Param("organizationId") UUID organizationId,
      @Param("title") String title,
      @Param("defVer") String defVer,
      @Param("accountId") UUID accountId,
      @Param("fieldValues") String fieldValues,
      @Param("changeRequestId") @Nullable UUID changeRequestId,
      @Param("description") @Nullable String description,
      @Param("gitLink") @Nullable String gitLink);

  /** 지금 버전(version이 없으면)이나 그 버전의 기록 한 줄 */
  @Nullable RecordRow record(@Param("id") UUID id, @Param("version") @Nullable Integer version);

  List<RecordRow> records(
      @Param("projectId") UUID projectId,
      @Param("kind") @Nullable String kind,
      @Param("conditions") ListConditions conditions);

  int countRecords(
      @Param("projectId") UUID projectId,
      @Param("kind") @Nullable String kind,
      @Param("conditions") ListConditions conditions);

  List<RecordRow> requirements(
      @Param("projectId") UUID projectId,
      @Param("query") RequirementQuery query,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countRequirements(@Param("projectId") UUID projectId, @Param("query") RequirementQuery query);

  List<VersionRow> versions(@Param("id") UUID id, @Param("conditions") ListConditions conditions);

  int countVersions(@Param("id") UUID id, @Param("conditions") ListConditions conditions);

  /** 같은 프로젝트에 그 종류의, 휴지통에 없는 기록이 있는가 */
  boolean refExists(
      @Param("projectId") UUID projectId, @Param("id") UUID id, @Param("kind") String kind);

  /** 그 기록이 어느 프로젝트의 공통 기능 영역인가 */
  boolean isCommonArea(@Param("recordId") UUID recordId);

  /** 프로젝트의 공통 기능 영역(없으면 null) */
  @Nullable UUID commonArea(@Param("projectId") UUID projectId);

  /** 프로젝트의 기능 영역(요구사항 문서) — 휴지통 · 영구 삭제 빼고, 지금 판 */
  List<RecordRow> areas(@Param("projectId") UUID projectId);

  /** 영역마다 그 영역을 가리키는 요구 수(휴지통 · 영구 삭제 빼고, 지금 판) — 「영역 ID:수」 */
  List<String> requirementCounts(@Param("projectId") UUID projectId);

  /** 요구 목록 줄의 계산 재료 — 지금 상위와 R1 수용 기준 줄의 가장 높은 등급 */
  List<RequirementExtra> requirementExtras(@Param("ids") List<UUID> ids);
}
