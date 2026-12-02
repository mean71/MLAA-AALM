package dev.mlaa.foundation.approval.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 결재 요청의 요청과 응답 */
public final class RecordApprovalRequestDtos {

  private RecordApprovalRequestDtos() {}

  /**
   * 결재 요청 올리기.
   *
   * @param targetVersion 승인받을 버전 — 지금 버전이어야 한다
   */
  public record Create(@JsonProperty("target_version") @NotNull @Min(1) Integer targetVersion) {}

  /**
   * 결재 요청 하나 — 상태는 계산(열림 · 닫힘 · 낡음).
   *
   * @param id 결재 요청
   * @param projectId 프로젝트
   * @param targetId 승인받을 기록
   * @param targetKind 대상 기록 종류
   * @param targetNo 대상 기록 번호
   * @param targetTitle 대상의 그 버전 제목
   * @param targetVersion 승인받을 버전
   * @param requesterId 요청한 계정
   * @param at 요청 시각
   * @param status 열림 · 닫힘 · 낡음
   * @param closedByApprovalId 그 버전을 승인한 승인 기록 — 닫힘이고 직접 승인일 때만
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      UUID id,
      @JsonProperty("project_id") UUID projectId,
      @JsonProperty("target_id") UUID targetId,
      @JsonProperty("target_kind") String targetKind,
      @JsonProperty("target_no") String targetNo,
      @JsonProperty("target_title") @Nullable String targetTitle,
      @JsonProperty("target_version") int targetVersion,
      @JsonProperty("requester_id") UUID requesterId,
      OffsetDateTime at,
      String status,
      @JsonProperty("closed_by_approval_id") @Nullable UUID closedByApprovalId) {}

  /**
   * 결재할 일 — 열린 요청 가운데 지금 계정이 승인할 수 있는 것.
   *
   * @param items 줄
   * @param total 전체 수(줄과 같은 거르기)
   * @param page 쪽
   * @param size 쪽 크기
   */
  public record Page(List<Item> items, int total, int page, int size) {}

  /**
   * 기록 하나의 열린 결재 요청 — 그 기록을 볼 수 있는 사람이 읽는다(쪽 나누기 없음).
   *
   * @param items 줄 — 먼저 올린 것부터
   * @param total 줄 수
   */
  public record RecordPage(List<Item> items, int total) {}
}
