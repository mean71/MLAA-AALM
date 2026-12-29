package dev.mlaa.foundation.records.mapper;

import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.domain.LastChangeRow;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.domain.ReferrerRow;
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
  List<LastChangeRow> lastChanges(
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
      @Param("gitLink") @Nullable String gitLink,
      @Param("origin") String origin,
      @Param("connectionId") @Nullable UUID connectionId);

  /** 지금 버전(version이 없으면)이나 그 버전의 기록 한 줄 */
  @Nullable RecordRow record(@Param("id") UUID id, @Param("version") @Nullable Integer version);

  /** 기록 목록 — 휴지통이면 휴지통의 기록만, 아니면 휴지통 밖의 기록만 */
  List<RecordRow> records(
      @Param("projectId") UUID projectId,
      @Param("kind") @Nullable String kind,
      @Param("trash") boolean trash,
      @Param("conditions") ListConditions conditions);

  int countRecords(
      @Param("projectId") UUID projectId,
      @Param("kind") @Nullable String kind,
      @Param("trash") boolean trash,
      @Param("conditions") ListConditions conditions);

  /** 휴지통으로 옮긴다 — 바뀐 줄 수(이미 휴지통이면 0) */
  int trash(@Param("id") UUID id, @Param("accountId") UUID accountId);

  /** 휴지통에서 꺼낸다 — 바뀐 줄 수(휴지통에 없거나 영구 삭제됐으면 0) */
  int untrash(@Param("id") UUID id);

  /** 그 상태 칸이 폐기가 아닌 가장 늦은 버전의 값(없으면 null) */
  @Nullable String lastStatusBeforeDiscard(@Param("id") UUID id, @Param("key") String key);

  /** 이 기록을 가리키는 같은 프로젝트의 지금 기록 한 쪽 */
  List<ReferrerRow> referrers(
      @Param("id") UUID id,
      @Param("projectId") UUID projectId,
      @Param("search") @Nullable String search,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countReferrers(
      @Param("id") UUID id,
      @Param("projectId") UUID projectId,
      @Param("search") @Nullable String search);

  /** 이 기록을 가리키는 그 종류의 지금 기록 수(휴지통 빼고) */
  int countReferrersOfKind(
      @Param("id") UUID id,
      @Param("projectId") UUID projectId,
      @Param("search") @Nullable String search,
      @Param("kind") String kind);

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

  /** {@link #refExists}와 같은 조건의 기록을 공유 잠금으로 잡고 그 ID를, 없거나 휴지통에 있으면 null(잠그지 않음) */
  @Nullable UUID refExistsForShare(
      @Param("projectId") UUID projectId, @Param("id") UUID id, @Param("kind") String kind);

  /** 이 기록이 이은 열린 링크(칸이 만든 것 빼고) 가운데 그 종류인 상대 — ID 차례 */
  List<UUID> openLinkTargets(@Param("recordId") UUID recordId, @Param("kinds") List<String> kinds);

  /** 그 기록을 공유 잠금한다(휴지통 여부와 무관 — 잠근 뒤 검사는 부르는 쪽이 한다) */
  @Nullable Integer lockShared(@Param("id") UUID id);

  /** 그 기록을 공유 잠금으로 잡고 그 ID를, 휴지통에 있으면 null(잠그지 않음) */
  @Nullable UUID liveForShare(@Param("id") UUID id);

  /** 이 조직의 구성원인가(떠난 구성원도 구성원이다 — 옛 기록이 가리킨 채 남는다) */
  boolean memberExists(@Param("memberId") UUID memberId);

  /** 그 기록이 어느 프로젝트의 공통 기능 영역인가 */
  boolean isCommonArea(@Param("recordId") UUID recordId);

  /** 프로젝트의 공통 기능 영역(없으면 null) */
  @Nullable UUID commonArea(@Param("projectId") UUID projectId);

  /** 프로젝트의 기능 영역(요구사항 문서) — 휴지통 · 영구 삭제 빼고, 지금 판 */
  List<RecordRow> areas(@Param("projectId") UUID projectId);

  /** 영역마다 그 영역을 가리키는 요구 수(휴지통 · 영구 삭제 빼고, 지금 판) — 「영역 ID:수」 */
  List<String> requirementCounts(@Param("projectId") UUID projectId);

  /** 요구 목록 줄의 계산 재료 — 지금 상위와 수용 기준 줄의 가장 높은 중요도 */
  List<RequirementExtra> requirementExtras(@Param("ids") List<UUID> ids);
}
