package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 가입 요청.
 *
 * @param email 가입 이메일(인증번호를 받은 주소)
 * @param organizationName 조직 이름
 * @param displayName 내 표시 이름
 * @param flowToken 인증번호를 받을 때 받은 흐름 값
 * @param emailCodeId 맞힌 인증번호 기록
 * @param invitationCode 가입 초대 코드(가입 문이 초대만일 때)
 * @param ageConfirmed 만 14세 이상 자기 확인 — 없거나 거짓이면 양식 오류(빈 값을 거짓으로 읽지 않는다)
 * @param consents 동의 · 고지 확인
 */
public record SignupRequest(
    @NotBlank @Email @Size(max = 254) String email,
    @JsonProperty("organization_name") @NotBlank @Size(max = 100) String organizationName,
    @JsonProperty("display_name") @NotBlank @Size(max = 100) String displayName,
    @JsonProperty("flow_token") @NotBlank @Size(max = 200) String flowToken,
    @JsonProperty("email_code_id") @NotNull UUID emailCodeId,
    @JsonProperty("invitation_code") @Nullable @Size(max = 200) String invitationCode,
    @JsonProperty("age_confirmed") @NotNull @AssertTrue Boolean ageConfirmed,
    @NotNull @Size(max = 10) List<@Valid Consent> consents) {

  /**
   * 동의 · 고지 확인 한 줄.
   *
   * @param item 항목
   * @param legalKind 고지 문서 종류
   * @param legalVersion 고지 문서 버전
   * @param choice 동의 · 거부
   */
  public record Consent(
      @NotBlank String item,
      @JsonProperty("legal_kind") @Nullable String legalKind,
      @JsonProperty("legal_version") @Nullable Integer legalVersion,
      @NotBlank String choice) {}
}
