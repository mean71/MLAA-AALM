package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 조직의 구성원 · 계정 연산의 본문 형 */
public final class OrgAccountDtos {

  private OrgAccountDtos() {}

  /**
   * 구성원 등록.
   *
   * @param name 이름
   * @param email 이메일
   * @param phone 전화
   */
  public record MemberCreate(
      @NotBlank @Size(max = 200) String name,
      @NotBlank @Email @Size(max = 254) String email,
      @Nullable @Size(max = 50) String phone) {}

  /**
   * 만든 것의 ID.
   *
   * @param id ID
   */
  public record Created(UUID id) {}

  /**
   * 계정 발급.
   *
   * @param roleGrants 함께 붙일 역할
   */
  public record AccountCreate(
      @JsonProperty("role_grants") @NotNull @Size(max = 20) List<@Valid RoleGrant> roleGrants) {}

  /**
   * 붙일 역할 하나.
   *
   * @param roleId 역할
   * @param scopeKind 조직 · 프로젝트
   * @param projectId 프로젝트 범위일 때
   */
  public record RoleGrant(
      @JsonProperty("role_id") @NotNull UUID roleId,
      @JsonProperty("scope_kind") @NotBlank String scopeKind,
      @JsonProperty("scope_project_id") @Nullable UUID projectId) {}

  /**
   * 계정에 구성원 연결.
   *
   * @param memberId 구성원
   * @param confirmedOutOfBand 다른 길로 본인을 확인했는가
   * @param sendLinkMail 링크 메일을 보낼 것인가
   */
  public record LinkCreate(
      @JsonProperty("member_id") @NotNull UUID memberId,
      @JsonProperty("confirmed_out_of_band") @Nullable Boolean confirmedOutOfBand,
      @JsonProperty("send_link_mail") @Nullable Boolean sendLinkMail) {}

  /**
   * 연결 결과 — 활성화 코드의 원문은 이 응답에서만 나간다.
   *
   * @param linkId 연결
   * @param activationCodeId 활성화 코드 기록
   * @param activationCode 활성화 코드 원문
   * @param expiresAt 코드의 기한
   */
  public record Linked(
      @JsonProperty("link_id") UUID linkId,
      @JsonProperty("activation_code_id") UUID activationCodeId,
      @JsonProperty("activation_code") String activationCode,
      @JsonProperty("activation_code_expires_at") OffsetDateTime expiresAt) {}

  /**
   * 계정 목록의 역할 한 줄.
   *
   * @param roleId 역할
   * @param roleName 역할 이름
   * @param scopeKind 범위
   * @param projectId 프로젝트 범위일 때
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RoleLine(
      @JsonProperty("role_id") UUID roleId,
      @JsonProperty("role_name") @Nullable String roleName,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("scope_project_id") @Nullable UUID projectId) {}

  /**
   * 계정 목록의 한 줄.
   *
   * @param id 계정
   * @param kind 계정 종류
   * @param display 화면에 보일 이름
   * @param linked 사람이 연결돼 있는가
   * @param memberId 구성원
   * @param memberName 구성원 이름
   * @param emailState 이메일 인증 상태
   * @param emailVerifiedAt 이메일 인증 시각
   * @param roles 유효한 역할
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AccountItem(
      UUID id,
      String kind,
      String display,
      boolean linked,
      @JsonProperty("member_id") @Nullable UUID memberId,
      @JsonProperty("member_name") @Nullable String memberName,
      @JsonProperty("email_state") @Nullable String emailState,
      @JsonProperty("email_verified_at") @Nullable OffsetDateTime emailVerifiedAt,
      List<RoleLine> roles) {}

  /**
   * 계정 목록.
   *
   * @param items 이 쪽의 줄
   * @param total 전체 수
   * @param page 쪽 번호(1부터)
   * @param size 쪽 크기
   */
  public record AccountPage(List<AccountItem> items, int total, int page, int size) {}

  /**
   * 계정 상세의 역할 할당 한 줄.
   *
   * @param id 할당
   * @param roleId 역할
   * @param roleName 역할 이름
   * @param scopeKind 범위
   * @param projectId 프로젝트 범위일 때
   * @param state 유효 · 회수됨
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record GrantLine(
      UUID id,
      @JsonProperty("role_id") UUID roleId,
      @JsonProperty("role_name") @Nullable String roleName,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("scope_project_id") @Nullable UUID projectId,
      String state) {}

  /**
   * 계정 상세.
   *
   * @param id 계정
   * @param kind 계정 종류
   * @param display 화면에 보일 이름
   * @param linked 사람이 연결돼 있는가
   * @param memberId 구성원
   * @param memberName 구성원 이름
   * @param emailState 이메일 인증 상태
   * @param emailVerifiedAt 이메일 인증 시각
   * @param retiredAt 폐기한 때
   * @param email 이메일
   * @param phone 전화
   * @param teamMemberships 팀 소속(팀 조각에서 채운다)
   * @param roleGrants 역할 할당
   * @param issuerId 발급한 계정
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AccountDetail(
      UUID id,
      String kind,
      String display,
      boolean linked,
      @JsonProperty("member_id") @Nullable UUID memberId,
      @JsonProperty("member_name") @Nullable String memberName,
      @JsonProperty("email_state") @Nullable String emailState,
      @JsonProperty("email_verified_at") @Nullable OffsetDateTime emailVerifiedAt,
      @JsonProperty("retired_at") @Nullable OffsetDateTime retiredAt,
      @Nullable String email,
      @Nullable String phone,
      @JsonProperty("team_memberships") List<Object> teamMemberships,
      @JsonProperty("role_grants") List<GrantLine> roleGrants,
      @JsonProperty("issuer_id") @Nullable UUID issuerId) {}
}
