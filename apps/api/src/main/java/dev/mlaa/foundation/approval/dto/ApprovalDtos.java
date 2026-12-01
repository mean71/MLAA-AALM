package dev.mlaa.foundation.approval.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** 승인 연산의 본문 형 */
public final class ApprovalDtos {

  private ApprovalDtos() {}

  /**
   * 승인 화면을 열 때 — 승인할 대상과 그 버전.
   *
   * @param targetKind 대상 종류
   * @param targetId 대상 기록
   * @param targetVersion 화면이 보고 있는 버전
   * @param approvalRequestId 결재 요청에서 연 승인이면 그 요청(대상 · 버전은 요청 줄에서 읽는다)
   * @param impactFingerprint 영향 지문 — 대상이 변경 요청이면 필수(승인 전 영향 미리보기의 지문 그대로), 다른 종류는 받지 않는다
   */
  public record ChallengeCreate(
      @JsonProperty("target_kind") @NotBlank String targetKind,
      @JsonProperty("target_id") @Nullable UUID targetId,
      @JsonProperty("target_version") @Nullable @Min(0) Integer targetVersion,
      @JsonProperty("project_id") @Nullable UUID projectId,
      @JsonProperty("request_digest") @Nullable @Size(max = 200) String requestDigest,
      @JsonProperty("approval_request_id") @Nullable UUID approvalRequestId,
      @JsonProperty("impact_fingerprint") @Nullable @Pattern(regexp = "^[0-9a-f]{64}$")
          String impactFingerprint,
      @JsonProperty("role_id") @Nullable UUID roleId) {

    /** 화면이 보고 있는 버전 — 보내지 않았으면 0(대상 버전이 없는 종류 · 결재 요청에서 읽는 경우) */
    public int version() {
      return targetVersion == null ? 0 : targetVersion;
    }
  }

  /**
   * 승인 도전값 — 이 값에 대한 패스키 서명만 승인으로 기록된다.
   *
   * @param id 도전값의 ID(승인할 때 다시 낸다)
   * @param expiresAt 기한
   * @param publicKey 브라우저의 패스키 호출에 넘길 선택지
   */
  public record Challenge(
      String id,
      @JsonProperty("expires_at") Instant expiresAt,
      @JsonProperty("public_key") JsonNode publicKey) {}

  /**
   * 승인 — 도전값과 패스키 확인 결과.
   *
   * @param challengeId 도전값의 ID
   * @param credential 브라우저가 만든 확인 결과 그대로
   * @param confirmBasis 확인 근거(글)
   */
  public record ApprovalCreate(
      @JsonProperty("challenge_id") @NotBlank @Size(max = 200) String challengeId,
      @NotNull JsonNode credential,
      @JsonProperty("confirm_basis") @Nullable @Size(max = 2000) String confirmBasis,
      @JsonProperty("role_id") @Nullable UUID roleId) {}

  /**
   * 승인 결과.
   *
   * @param id 승인
   * @param approvedAt 승인한 때
   * @param selfApproval 자기가 쓴 것을 자기가 승인했는가
   */
  public record Approved(
      UUID id,
      @JsonProperty("approved_at") OffsetDateTime approvedAt,
      @JsonProperty("self_approval") boolean selfApproval) {}

  /**
   * 승인 목록의 한 줄.
   *
   * @param id 승인
   * @param method 확인 방법
   * @param targetVersion 승인한 버전
   * @param actionId 판정한 행위
   * @param basisGrantId 근거 할당
   * @param samePerson 자기 승인인가
   * @param approvedAt 승인한 때
   * @param accountId 승인한 계정
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ApprovalItem(
      UUID id,
      String method,
      @JsonProperty("target_ver") int targetVersion,
      @JsonProperty("action_id") String actionId,
      @JsonProperty("basis_grant_id") @Nullable UUID basisGrantId,
      @JsonProperty("same_person") boolean samePerson,
      @JsonProperty("approved_at") OffsetDateTime approvedAt,
      @JsonProperty("acc_id") UUID accountId) {}

  /**
   * 승인 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record ApprovalPage(List<ApprovalItem> items, int total, int page, int size) {}
}
