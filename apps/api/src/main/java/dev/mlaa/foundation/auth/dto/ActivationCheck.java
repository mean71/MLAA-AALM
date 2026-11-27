package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

/** 활성화 코드 확인 — 첫 접속 화면이 코드를 받아 열 때 */
public final class ActivationCheck {

  private ActivationCheck() {}

  /**
   * 요청.
   *
   * @param activationCode 활성화 코드 원문(링크의 값 · 발급자가 전한 코드)
   */
  public record Request(
      @JsonProperty("activation_code") @NotBlank @Size(max = 200) String activationCode) {}

  /**
   * 답 — 쓸 수 없는 코드면 valid만 거짓으로 준다(까닭과 계정은 알려 주지 않는다).
   *
   * @param valid 쓸 수 있는 코드인가
   * @param accountDisplay 이 코드로 열릴 계정(화면에 보일 이름)
   * @param accountKind 계정 종류
   * @param emailVerified 이메일 인증을 마쳤는가(마쳤으면 패스키 등록으로 간다)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Response(
      boolean valid,
      @JsonProperty("account_display") @Nullable String accountDisplay,
      @JsonProperty("account_kind") @Nullable String accountKind,
      @JsonProperty("email_verified") @Nullable Boolean emailVerified) {}
}
