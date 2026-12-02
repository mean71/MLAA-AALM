package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * 고지 문서 한 버전과 그 종류의 버전 이력.
 *
 * @param kind 문서 종류
 * @param version 버전
 * @param effectiveAt 시행 시각
 * @param body 본문
 * @param history 그 종류의 버전 이력(새 버전이 앞)
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record LegalDocumentResponse(
    String kind,
    int version,
    @JsonProperty("effective_at") OffsetDateTime effectiveAt,
    String body,
    List<History> history) {

  /**
   * 이력 한 줄.
   *
   * @param version 버전
   * @param effectiveAt 시행 시각
   * @param postedAt 게시 시각
   * @param summary 바뀐 요지
   * @param adverse 이용자에게 불리한 변경
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record History(
      int version,
      @JsonProperty("effective_at") OffsetDateTime effectiveAt,
      @JsonProperty("posted_at") OffsetDateTime postedAt,
      @Nullable String summary,
      boolean adverse) {}
}
