package dev.mlaa.foundation.changerequest.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 재확인 대상 연산의 본문 형 */
public final class RecheckTargetDtos {

  private RecheckTargetDtos() {}

  /**
   * 재확인 대상 한 줄.
   *
   * @param kind 원인 기록의 종류
   * @param causeId 원인 기록
   * @param causeVersion 원인 기록의 새 버전
   * @param targetId 영향받는 기록
   * @param targetVersion 기대던 버전
   * @param viaKind 후보가 된 추적 링크 종류
   * @param close 해결 유형(열려 있으면 없음)
   * @param reason 영향 없음 이유
   * @param closedBy 닫은 계정
   * @param closedAt 닫은 시각
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      String kind,
      @JsonProperty("cause_rec_id") UUID causeId,
      @JsonProperty("cause_ver") int causeVersion,
      @JsonProperty("target_id") UUID targetId,
      @JsonProperty("target_ver") int targetVersion,
      @JsonProperty("via_kind") String viaKind,
      @Nullable String close,
      @Nullable String reason,
      @JsonProperty("by_id") @Nullable UUID closedBy,
      @JsonProperty("recheck_target_at") @Nullable OffsetDateTime closedAt) {}

  /**
   * 재확인 대상 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record Page(List<Item> items, int total, int page, int size) {}
}
