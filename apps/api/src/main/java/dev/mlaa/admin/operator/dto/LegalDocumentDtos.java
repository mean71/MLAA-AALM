package dev.mlaa.admin.operator.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 서비스 관리 — 고지 문서 새 버전 게시 */
public final class LegalDocumentDtos {

  private LegalDocumentDtos() {}

  /**
   * 새 버전 게시.
   *
   * @param kind 문서 종류(이용약관 · 개인정보 처리방침 · 운영 고지)
   * @param effectiveDate 시행일(서비스 날짜 — 한국 시각, YYYY-MM-DD)
   * @param summary 바뀐 요지 — 변경 이력에 실린다
   * @param body 전문
   * @param adverse 이용자에게 불리한 변경 — 없으면 아니요. 가입자가 있으면 안내 기간 30일(아니면 7일)
   * @param approvalId 이 게시에 묶인 본인 패스키 승인 — 없으면 422(판정 뒤에 본다 — 다른 계정 종류에는 없는 주소와 같은 답)
   */
  public record LegalDocumentPublish(
      @NotBlank @Size(max = 20) String kind,
      @JsonProperty("effective_date") @NotBlank @Pattern(regexp = "[0-9]{4}-[0-9]{2}-[0-9]{2}")
          String effectiveDate,
      @NotBlank @Size(max = 2000) String summary,
      @NotBlank @Size(max = 20000) String body,
      @Nullable Boolean adverse,
      @JsonProperty("approval_id") @Nullable UUID approvalId) {

    /** 불리한 변경인가 — 보내지 않았으면 아니요 */
    public boolean isAdverse() {
      return Boolean.TRUE.equals(adverse);
    }
  }

  /**
   * 게시한 버전.
   *
   * @param kind 문서 종류
   * @param version 새 버전
   * @param effectiveAt 시행 시각
   * @param postedAt 게시 시각
   * @param adverse 이용자에게 불리한 변경
   * @param eventId 조직 밖 사건 「고지 문서 게시」
   */
  public record LegalDocumentPublished(
      String kind,
      int version,
      @JsonProperty("effective_at") OffsetDateTime effectiveAt,
      @JsonProperty("posted_at") OffsetDateTime postedAt,
      boolean adverse,
      @JsonProperty("event_id") UUID eventId) {}
}
