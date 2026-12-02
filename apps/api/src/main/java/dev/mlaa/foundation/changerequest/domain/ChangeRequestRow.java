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
 * @param stale 대상 가운데 하나라도 요청이 본 버전보다 새 버전이 되었는가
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
    @Nullable OffsetDateTime approvalAt,
    boolean stale) {

  /** 상태는 저장하지 않고 계산한다 — 닫히지 않았는데 대상이 새 버전이 되었으면 낡음(반영할 수 없어 다시 올린다) */
  public String status() {
    if (rejectedAt != null) {
      return "반려됨";
    }
    if (approvalId != null) {
      return "반영됨";
    }
    return stale ? "낡음" : "열림";
  }

  /** 아직 닫히지 않았는가(열림 · 낡음) — 반려는 낡아도 할 수 있다 */
  public boolean open() {
    return rejectedAt == null && approvalId == null;
  }
}
