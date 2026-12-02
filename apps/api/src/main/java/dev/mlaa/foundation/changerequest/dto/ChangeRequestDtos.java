package dev.mlaa.foundation.changerequest.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 변경 요청 연산의 본문 형 */
public final class ChangeRequestDtos {

  private ChangeRequestDtos() {}

  /**
   * 칸 하나를 가리키는 경로 — 머리의 칸 {field} · 줄의 칸 {field, array, line_id} · 줄 하나 {array, line_id}(빼기 · 통째로
   * 바꾸기) · 새 줄 {array, client_line_key}(더하기) · 줄 ID가 없는 배열 전체 {array}.
   *
   * @param field 속성 이름(제목은 title) — 줄 하나 · 배열 전체면 비운다
   * @param array 줄의 칸 · 줄 하나 · 배열 전체면 그 배열 이름
   * @param lineId 있던 줄이면 줄 ID
   * @param clientLineKey 새 줄이면 화면이 붙인 임시 열쇠
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record FieldPath(
      @Nullable @Size(min = 1, max = 200) String field,
      @Nullable @Size(min = 1, max = 100) String array,
      @JsonProperty("line_id") @Nullable Integer lineId,
      @JsonProperty("client_line_key") @Nullable @Size(min = 1, max = 100) String clientLineKey) {

    /** 칸 경로 — 줄 ID · 임시 열쇠가 없는 옛 꼴 */
    public FieldPath(@Nullable String field, @Nullable String array, @Nullable Integer lineId) {
      this(field, array, lineId, null);
    }
  }

  /**
   * 바뀌는 칸 하나.
   *
   * @param path 칸 경로
   * @param old 지금 값(응답에만)
   * @param newValue 새 값
   */
  public record Change(
      @NotNull @Valid FieldPath path,
      @Nullable Object old,
      @JsonProperty("new_value") @Nullable Object newValue) {}

  /**
   * 대상 기록 하나와 그 기록의 바뀌는 칸.
   *
   * @param targetId 대상 기록
   * @param seenVersion 제안이 본 버전
   * @param changes 바뀌는 칸
   */
  public record Target(
      @JsonProperty("target_id") @NotNull UUID targetId,
      @JsonProperty("seen_ver") @Min(1) int seenVersion,
      @NotEmpty @Size(max = 200) List<@Valid Change> changes) {}

  /**
   * 변경 요청 만들기.
   *
   * @param targets 대상들
   * @param reason 올리는 까닭
   */
  public record Create(
      @NotEmpty @Size(max = 50) List<@Valid Target> targets,
      @Nullable @Size(max = 2000) String reason) {}

  /**
   * 반영 — 이 변경 요청에 대해 받은 승인을 낸다.
   *
   * @param approvalId 승인
   */
  public record Apply(@JsonProperty("approval_id") @NotNull UUID approvalId) {}

  /**
   * 반려.
   *
   * @param rejectReason 반려하는 까닭
   */
  public record Reject(
      @JsonProperty("reject_reason") @Nullable @Size(max = 2000) String rejectReason) {}

  /**
   * 만들거나 바꾼 것.
   *
   * @param id ID
   * @param version 버전
   */
  public record Changed(UUID id, int version) {}

  /**
   * 변경 요청 한 건.
   *
   * @param id 변경 요청
   * @param status 상태(열림 · 반영됨 · 반려됨)
   * @param accountId 올린 계정
   * @param reason 올린 까닭
   * @param at 올린 때
   * @param approvalId 반영에 쓴 승인
   * @param approvalAt 승인한 때
   * @param doneAt 닫힌 때
   * @param rejectReason 반려한 까닭(없으면 빔)
   * @param rejectedAt 반려한 때(반려 안 됐으면 빔)
   * @param targets 대상과 바뀌는 칸
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record View(
      UUID id,
      String status,
      @JsonProperty("acc_id") UUID accountId,
      @Nullable String reason,
      OffsetDateTime at,
      @JsonProperty("approval_id") @Nullable UUID approvalId,
      @JsonProperty("approval_at") @Nullable OffsetDateTime approvalAt,
      @JsonProperty("done_at") @Nullable OffsetDateTime doneAt,
      @JsonProperty("reject_reason") @Nullable String rejectReason,
      @JsonProperty("rejected_at") @Nullable OffsetDateTime rejectedAt,
      List<Target> targets) {

    /** 낸 시각의 옛 이름 — 계약이 호환으로만 남긴 칸(at과 같은 값) */
    @JsonProperty("change_request_at")
    public OffsetDateTime changeRequestAt() {
      return at;
    }
  }

  /**
   * 변경 요청 목록의 한 줄.
   *
   * @param id 변경 요청
   * @param status 상태
   * @param accountId 올린 계정
   * @param reason 올린 까닭
   * @param at 올린 때
   * @param approvalId 반영에 쓴 승인
   * @param approvalAt 승인한 때
   * @param doneAt 닫힌 때
   * @param rejectReason 반려한 까닭
   * @param applyKind 반영의 갈래
   * @param targets 대상과 바뀌는 칸
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      UUID id,
      String status,
      @JsonProperty("acc_id") UUID accountId,
      @Nullable String reason,
      OffsetDateTime at,
      @JsonProperty("approval_id") @Nullable UUID approvalId,
      @JsonProperty("approval_at") @Nullable OffsetDateTime approvalAt,
      @JsonProperty("done_at") @Nullable OffsetDateTime doneAt,
      @JsonProperty("reject_reason") @Nullable String rejectReason,
      @JsonProperty("apply_kind") @Nullable String applyKind,
      List<Target> targets) {}

  /**
   * 변경 요청 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record Page(List<Item> items, int total, int page, int size) {}
}
