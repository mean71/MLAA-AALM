package dev.mlaa.foundation.changerequest.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 변경 요청 한 줄.
 *
 * @param id 변경 요청
 * @param projectId 프로젝트
 * @param accountId 올린 계정
 * @param reason 올린 까닭
 * @param at 올린 때
 * @param approvalId 반영에 쓴 승인
 * @param rejectedAt 반려한 때
 * @param rejectReason 반려한 까닭
 * @param applyKind 반영의 갈래(제안 반영 · 승인본 변경)
 * @param approvalAt 승인한 때
 */
public record ChangeRequestRow(
    UUID id,
    UUID projectId,
    UUID accountId,
    @Nullable String reason,
    OffsetDateTime at,
    @Nullable UUID approvalId,
    @Nullable OffsetDateTime rejectedAt,
    @Nullable String rejectReason,
    @Nullable String applyKind,
    @Nullable OffsetDateTime approvalAt) {

  /** 상태는 저장하지 않고 계산한다 */
  public String status() {
    if (rejectedAt != null) {
      return "반려됨";
    }
    return approvalId != null ? "반영됨" : "열림";
  }
}
