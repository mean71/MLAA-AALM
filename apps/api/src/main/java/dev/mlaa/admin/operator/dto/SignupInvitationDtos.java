package dev.mlaa.admin.operator.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 서비스 관리 — 가입 초대의 본문 형 */
public final class SignupInvitationDtos {

  private SignupInvitationDtos() {}

  /**
   * 초대 만들기.
   *
   * @param memo 받는 사람 메모(선택)
   * @param expiresOn 기한 — 이 날(서비스 날짜)까지 쓸 수 있다
   */
  public record InvitationCreate(
      @Nullable @Size(max = 500) String memo,
      @JsonProperty("expires_on") @NotNull LocalDate expiresOn) {}

  /**
   * 만든 초대 — 코드와 링크의 원문은 이 응답에만 싣는다.
   *
   * @param id 초대
   * @param invitationCode 초대 코드 원문
   * @param invitationLink 가입 화면 링크(코드는 주소의 # 뒤)
   * @param expiresAt 기한이 끝나는 시각
   */
  public record InvitationCreated(
      UUID id,
      @JsonProperty("invitation_code") String invitationCode,
      @JsonProperty("invitation_link") String invitationLink,
      @JsonProperty("expires_at") OffsetDateTime expiresAt) {}

  /**
   * 초대 회수.
   *
   * @param reason 회수 이유
   */
  public record InvitationRevoke(@NotBlank @Size(max = 1000) String reason) {}

  /**
   * 회수한 초대.
   *
   * @param id 초대
   * @param revokedAt 회수한 시각
   */
  public record InvitationRevoked(UUID id, @JsonProperty("revoked_at") OffsetDateTime revokedAt) {}

  /**
   * 초대 한 줄 — 코드와 링크의 원문은 없다.
   *
   * @param id 초대
   * @param memo 받는 사람 메모
   * @param status 안 쓰임 · 쓰임 · 기한 지남 · 회수됨
   * @param createdAt 만든 때
   * @param expiresAt 기한이 끝나는 시각
   * @param usedAt 쓰인 때
   * @param revokedAt 회수한 때
   * @param revokeReason 회수 이유
   * @param issuedBy 만든 사람(서비스 관리자의 이름)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record InvitationItem(
      UUID id,
      @Nullable String memo,
      String status,
      @JsonProperty("created_at") @Nullable OffsetDateTime createdAt,
      @JsonProperty("expires_at") OffsetDateTime expiresAt,
      @JsonProperty("used_at") @Nullable OffsetDateTime usedAt,
      @JsonProperty("revoked_at") @Nullable OffsetDateTime revokedAt,
      @JsonProperty("revoke_reason") @Nullable String revokeReason,
      @JsonProperty("issued_by") @Nullable String issuedBy) {}

  /**
   * 초대 목록 한 쪽.
   *
   * @param items 줄
   * @param total 조건에 맞는 전체 수
   * @param page 쪽
   * @param size 한 쪽 줄 수
   */
  public record InvitationPage(List<InvitationItem> items, int total, int page, int size) {}
}
