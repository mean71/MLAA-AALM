package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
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
   * @param actionGrants 역할과 따로 계정에 직접 켤 행위(없으면 켜지 않는다)
   */
  public record AccountCreate(
      @JsonProperty("role_grants") @NotNull @Size(max = 20) List<@Valid RoleGrant> roleGrants,
      @JsonProperty("action_grants") @Nullable @Size(max = 20)
          List<@Valid ActionGrant> actionGrants) {}

  /**
   * 직접 켤 행위 하나.
   *
   * @param actionId 행위 — 「직접 켤 수 있음」인 것만
   * @param scopeKind 조직 · 프로젝트
   * @param projectId 프로젝트 범위일 때
   */
  public record ActionGrant(
      @JsonProperty("action_id") @NotBlank @Pattern(regexp = "^P-[A-Z0-9-]+$") String actionId,
      @JsonProperty("scope_kind") @NotBlank String scopeKind,
      @JsonProperty("scope_project_id") @Nullable UUID projectId) {}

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
   * 구성원 하나 — 계정에 이을 사람 고르기.
   *
   * @param id 구성원
   * @param name 표시 이름
   * @param email 이메일
   * @param linked 지금 이어진 계정이 있나
   * @param accountId 지금 이어진 계정
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record MemberItem(
      UUID id,
      String name,
      String email,
      boolean linked,
      @JsonProperty("account_id") @Nullable UUID accountId) {}

  /**
   * 구성원 목록 — 지금 이어진 계정이 없는 구성원이 위에.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽
   * @param size 쪽 크기
   */
  public record MemberPage(List<MemberItem> items, int total, int page, int size) {}

  /**
   * 계정 상세의 역할 할당 한 줄.
   *
   * @param id 할당
   * @param roleId 역할
   * @param roleName 역할 이름
   * @param scopeKind 범위
   * @param projectId 프로젝트 범위일 때
   * @param state 유효 · 회수됨
   * @param samePerson 같은 사람 표지
   * @param basisGrantId 근거 할당
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record GrantLine(
      UUID id,
      @JsonProperty("role_id") UUID roleId,
      @JsonProperty("role_name") @Nullable String roleName,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("scope_project_id") @Nullable UUID projectId,
      String state,
      @JsonProperty("same_person") boolean samePerson,
      @JsonProperty("basis_grant_id") @Nullable UUID basisGrantId) {}

  /**
   * 팀 소속 한 줄.
   *
   * @param id 팀 소속
   * @param teamId 팀
   * @param teamName 팀 이름
   * @param memberId 구성원
   * @param memberName 구성원 이름
   * @param joinedAt 넣은 때
   * @param leftAt 뺀 때(비면 지금 소속)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record MembershipLine(
      UUID id,
      @JsonProperty("team_id") UUID teamId,
      @JsonProperty("team_name") String teamName,
      @JsonProperty("member_id") UUID memberId,
      @JsonProperty("member_name") String memberName,
      @JsonProperty("joined_at") OffsetDateTime joinedAt,
      @JsonProperty("left_at") @Nullable OffsetDateTime leftAt) {}

  /**
   * 유효 권한이 어디서 왔는가 한 줄.
   *
   * @param kind 역할 · 직접
   * @param grantId 그 역할 할당, 또는 그 직접 허용
   * @param roleId 역할(역할에서 왔을 때)
   * @param roleName 역할 이름(역할에서 왔을 때)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ActionSource(
      String kind,
      @JsonProperty("grant_id") UUID grantId,
      @JsonProperty("role_id") @Nullable UUID roleId,
      @JsonProperty("role_name") @Nullable String roleName) {}

  /**
   * 유효 권한 한 줄.
   *
   * @param actionId 행위
   * @param scopeKind 조직 · 프로젝트
   * @param projectId 프로젝트 범위일 때
   * @param sources 어디서 왔는가 — 역할 할당과 직접 허용 둘 다면 둘 다
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record EffectiveAction(
      @JsonProperty("action_id") String actionId,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("scope_project_id") @Nullable UUID projectId,
      List<ActionSource> sources) {}

  /**
   * 계정 상세의 직접 허용 한 줄.
   *
   * @param id 직접 허용
   * @param actionId 켠 행위
   * @param scopeKind 조직 · 프로젝트
   * @param projectId 프로젝트 범위일 때
   * @param state 켜짐 · 꺼짐 · 효력 없음(끄지 않았지만 지금은 판정에 들지 않는다)
   * @param byId 켠 계정
   * @param byName 켠 사람 이름
   * @param basisGrantId 근거가 된 켠 계정의 역할 할당
   * @param grantedAt 켠 때
   * @param samePerson 켠 때 켠 계정과 받는 계정이 같은 사람에게 이어져 있었나
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ActionGrantLine(
      UUID id,
      @JsonProperty("action_id") String actionId,
      @JsonProperty("scope_kind") String scopeKind,
      @JsonProperty("scope_project_id") @Nullable UUID projectId,
      String state,
      @JsonProperty("by_id") UUID byId,
      @JsonProperty("by_name") @Nullable String byName,
      @JsonProperty("basis_grant_id") UUID basisGrantId,
      @JsonProperty("granted_at") OffsetDateTime grantedAt,
      @JsonProperty("same_person") boolean samePerson) {}

  /**
   * 계정 상세.
   *
   * @param id 계정
   * @param kind 계정 종류
   * @param display 화면에 보일 이름
   * @param linked 사람이 연결돼 있는가
   * @param memberId 마지막으로 연결된 구성원
   * @param memberName 구성원 이름
   * @param emailState 이메일 인증 상태
   * @param emailVerifiedAt 이메일 인증 시각
   * @param retiredAt 폐기한 때
   * @param unlinkedAt 마지막 연결의 해제 시각
   * @param email 이메일
   * @param phone 전화
   * @param teamMemberships 그 구성원의 팀 소속(뺀 줄 포함)
   * @param roleGrants 역할 할당
   * @param effectiveActions 유효 권한
   * @param issuerId 발급한 계정
   * @param actionGrants 계정에 직접 켠 행위(끈 것 포함)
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
      @JsonProperty("unlinked_at") @Nullable OffsetDateTime unlinkedAt,
      @Nullable String email,
      @Nullable String phone,
      @JsonProperty("team_memberships") List<MembershipLine> teamMemberships,
      @JsonProperty("role_grants") List<GrantLine> roleGrants,
      @JsonProperty("effective_actions") List<EffectiveAction> effectiveActions,
      @JsonProperty("issuer_id") @Nullable UUID issuerId,
      @JsonProperty("action_grants") List<ActionGrantLine> actionGrants) {}

  /**
   * 구성원 고치기 — 보내지 않은 휴대폰은 비운다.
   *
   * @param name 이름
   * @param email 이메일(저장 한도 254자)
   * @param phone 휴대폰(국제 형식)
   */
  public record MemberUpdate(
      @NotBlank @Size(max = 100) String name,
      @NotBlank @Email @Size(max = 254) String email,
      @Nullable @Pattern(regexp = "^\\+[1-9][0-9]{6,14}$") String phone) {}

  /**
   * 활성화 코드 목록의 한 줄 — 코드 원문과 해시는 없다.
   *
   * @param id 활성화 코드
   * @param delivery 전달 경로
   * @param mailState 링크 메일 발송 상태
   * @param usedAt 쓴 시각
   * @param usedDevice 쓴 기기 종류
   * @param usedAuthenticatorId 코드로 등록된 확인 수단
   * @param revokedAt 철회 시각
   * @param expiresAt 기한
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ActivationCodeItem(
      UUID id,
      String delivery,
      @JsonProperty("mail_state") @Nullable String mailState,
      @JsonProperty("used_at") @Nullable OffsetDateTime usedAt,
      @JsonProperty("used_device") @Nullable String usedDevice,
      @JsonProperty("used_authenticator_id") @Nullable UUID usedAuthenticatorId,
      @JsonProperty("revoked_at") @Nullable OffsetDateTime revokedAt,
      @JsonProperty("expires_at") OffsetDateTime expiresAt) {}

  /**
   * 활성화 코드 목록.
   *
   * @param items 이 쪽의 줄
   * @param total 전체 수
   * @param page 쪽 번호(1부터)
   * @param size 쪽 크기
   */
  public record ActivationCodePage(List<ActivationCodeItem> items, int total, int page, int size) {}

  /**
   * 활성화 코드 다시 보내기.
   *
   * @param sendLinkMail 링크 메일을 구성원 이메일로 보낼 것인가
   */
  public record Resend(@JsonProperty("send_link_mail") @Nullable Boolean sendLinkMail) {}

  /**
   * 새 활성화 코드 — 원문은 이 응답에서만 나간다.
   *
   * @param activationCodeId 새 코드
   * @param activationCode 원문
   * @param expiresAt 기한
   */
  public record Resent(
      @JsonProperty("activation_code_id") UUID activationCodeId,
      @JsonProperty("activation_code") String activationCode,
      @JsonProperty("activation_code_expires_at") OffsetDateTime expiresAt) {}

  /** 본문 칸이 없는 쓰기 — 빈 객체 */
  public record Empty() {}
}
