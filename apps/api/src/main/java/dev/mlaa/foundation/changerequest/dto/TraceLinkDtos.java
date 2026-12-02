package dev.mlaa.foundation.changerequest.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 추적 링크의 요청과 응답 */
public final class TraceLinkDtos {

  private TraceLinkDtos() {}

  /**
   * 잇기 — 링크 ID는 서버가 만든다. 끊기는 …/end.
   *
   * @param id 폐지된 끊기 꼴의 링크 ID — 보내면 422
   * @param fromId 출발 기록
   * @param fromVersion 출발 기록의 본 버전(주면 지금 버전과 같아야 한다)
   * @param toId 상대 기록
   * @param toVersion 상대 기록의 본 버전(상대 기록이 있으면 필수 — 지금 버전과 같아야 한다)
   * @param toPubId 상대 확정본
   * @param fromItem 출발 줄 ID
   * @param toItem 상대 줄 ID
   * @param kind 링크 종류
   * @param toClause 대상 조항
   * @param reason 링크 이유
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Write(
      @Nullable UUID id,
      @JsonProperty("from_id") @Nullable UUID fromId,
      @JsonProperty("from_ver") @Nullable Integer fromVersion,
      @JsonProperty("to_id") @Nullable UUID toId,
      @JsonProperty("to_ver") @Nullable Integer toVersion,
      @JsonProperty("to_pub_id") @Nullable UUID toPubId,
      @JsonProperty("from_item") @Nullable Integer fromItem,
      @JsonProperty("to_item") @Nullable Integer toItem,
      @Nullable @Size(max = 100) String kind,
      @JsonProperty("to_clause") @Nullable @Size(max = 500) String toClause,
      @Nullable @Size(max = 20000) String reason) {}

  /**
   * 이은 링크 — 링크 ID와 양 끝 · 고정 판 · 종류.
   *
   * @param id 추적 링크
   * @param fromId 출발 기록
   * @param fromVersion 출발 기록의 그때 버전
   * @param toId 상대 기록
   * @param toVersion 상대 기록의 그때 버전
   * @param kind 링크 종류
   */
  public record Linked(
      UUID id,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("from_ver") int fromVersion,
      @JsonProperty("to_id") UUID toId,
      @JsonProperty("to_ver") int toVersion,
      String kind) {}

  /**
   * 끊기.
   *
   * @param baseVersion 출발 기록의 내가 본 버전
   */
  public record End(@JsonProperty("base_version") @NotNull @Min(1) Integer baseVersion) {}

  /**
   * 끊은 링크.
   *
   * @param id 추적 링크
   * @param endedAt 끊은 시각
   */
  public record Ended(UUID id, @JsonProperty("ended_at") OffsetDateTime endedAt) {}

  /**
   * 기록의 추적 링크 한 줄 — 저장된 출발 → 상대 방향 그대로. 빈 값은 칸을 보내지 않는다.
   *
   * @param id 추적 링크
   * @param kind 링크 종류
   * @param fromId 출발 기록
   * @param fromVersion 출발 기록의 그때 버전(옛 링크는 빔 — 판 미확인)
   * @param toId 상대 기록
   * @param toVersion 이을 때의 상대 버전
   * @param toPubId 상대 확정본
   * @param fromItem 출발 줄 ID
   * @param toItem 상대 줄 ID
   * @param toClause 상대 조항
   * @param fromField 칸이 가리켜서 생긴 연결이면 그 칸
   * @param endedAt 끊은 때
   * @param stale 낡은 버전 참조인가(판 미확인이면 빔)
   * @param archivedReference 보관된 기록 참조인가
   * @param recordKind 표시 상대 기록의 종류
   * @param toLatest 표시 상대 기록의 지금 버전
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      UUID id,
      String kind,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("from_ver") @Nullable Integer fromVersion,
      @JsonProperty("to_id") @Nullable UUID toId,
      @JsonProperty("to_ver") @Nullable Integer toVersion,
      @JsonProperty("to_pub_id") @Nullable UUID toPubId,
      @JsonProperty("from_item") @Nullable Integer fromItem,
      @JsonProperty("to_item") @Nullable Integer toItem,
      @JsonProperty("to_clause") @Nullable String toClause,
      @JsonProperty("from_field") @Nullable String fromField,
      @JsonProperty("ended_at") @Nullable OffsetDateTime endedAt,
      @Nullable Boolean stale,
      @JsonProperty("archref") boolean archivedReference,
      @JsonProperty("record_kind") String recordKind,
      @JsonProperty("to_latest") int toLatest) {}

  /**
   * 추적 링크 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽
   * @param size 쪽 크기
   */
  public record Page(List<Item> items, int total, int page, int size) {}

  /**
   * 기록의 낡은 링크 한 줄 — 이 기록에서 나가는 살아 있는 링크 가운데 상대가 그 뒤 새 판이 됐거나 보관된 것.
   *
   * @param toId 상대 기록
   * @param toVersion 이을 때 고정한 상대 판
   * @param latestVersion 상대의 지금 판
   * @param stale 낡은 버전 참조인가
   * @param archivedReference 보관된 기록 참조인가
   * @param impacted 이 기록에 그 상대가 원인인 열린 재확인 대상이 있는가
   * @param targetId 그 재확인 대상의 영향받는 기록(이 기록)
   * @param targetVersion 그 재확인 대상이 기대던 판
   * @param close 마지막 재확인 대상의 해결 유형(열려 있으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record StaleItem(
      @JsonProperty("to_id") UUID toId,
      @JsonProperty("to_ver") int toVersion,
      @JsonProperty("version_file_ver") int latestVersion,
      boolean stale,
      @JsonProperty("archref") boolean archivedReference,
      boolean impacted,
      @JsonProperty("target_id") @Nullable UUID targetId,
      @JsonProperty("target_ver") @Nullable Integer targetVersion,
      @Nullable String close) {}

  /** 낡은 링크 목록 */
  public record StalePage(List<StaleItem> items, int total, int page, int size) {}

  /**
   * 이 기록을 가리키는 지금 기록 한 줄 — 들어오는 살아 있는 링크.
   *
   * @param kind 가리키는 기록의 종류
   * @param title 가리키는 기록의 지금 제목
   * @param fromId 가리키는 기록
   * @param linkKind 링크 종류
   * @param field 칸이 가리켜서 생긴 연결이면 그 칸
   * @param toVersion 가리킨 그때 판(이 기록의)
   * @param toClause 가리킨 조항
   * @param targetId 가리키는 기록에 이 기록이 원인인 재확인 대상이 있으면 그 기록
   * @param close 마지막 재확인 대상의 해결 유형(열려 있으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ReferrerItem(
      String kind,
      @Nullable String title,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("trace_link_kind") String linkKind,
      @Nullable String field,
      @JsonProperty("to_ver") int toVersion,
      @JsonProperty("to_clause") @Nullable String toClause,
      @JsonProperty("target_id") @Nullable UUID targetId,
      @Nullable String close) {}

  /** 가리키는 기록 목록 */
  public record ReferrerPage(List<ReferrerItem> items, int total, int page, int size) {}
}
