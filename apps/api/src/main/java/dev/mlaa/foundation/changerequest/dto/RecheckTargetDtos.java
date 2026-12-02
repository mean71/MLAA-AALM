package dev.mlaa.foundation.changerequest.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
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
   * @param id 재확인 대상 — 닫기의 열쇠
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
      UUID id,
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

  /**
   * 닫기 본문.
   *
   * @param id 재확인 대상
   * @param close 해결 유형
   * @param fixVersion 갱신한 버전(갱신함일 때 — 영향받은 기록의 새 버전)
   * @param fixChangeRequest 갱신한 변경 요청(갱신함일 때 — 그 기록을 대상으로 한 변경 요청)
   * @param reason 이유(영향 없음일 때 필수)
   */
  public record Close(
      @Nullable UUID id,
      @Nullable String close,
      @JsonProperty("fix_ver") @Nullable @Min(1) Integer fixVersion,
      @JsonProperty("fix_cp_id") @Nullable UUID fixChangeRequest,
      @Nullable @Size(max = 20000) String reason) {}

  /**
   * 닫은 결과 — 재확인 대상은 버전이 없어 ID만.
   *
   * @param id 닫은 재확인 대상
   */
  public record Closed(UUID id) {}
}
