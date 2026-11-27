package dev.mlaa.foundation.account.controller;

import dev.mlaa.foundation.account.dto.EmailCodeRequest;
import dev.mlaa.foundation.account.dto.EmailCodeResponse;
import dev.mlaa.foundation.account.dto.EmailCodeVerifyRequest;
import dev.mlaa.foundation.account.dto.EmailCodeVerifyResponse;
import dev.mlaa.foundation.account.service.SignupEmailCodeService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 이메일 인증번호 — 로그인 전(가입 화면)에서 부른다 */
@RestController
@Validated
class SignupEmailCodeController {

  private final SignupEmailCodeService codes;

  SignupEmailCodeController(SignupEmailCodeService codes) {
    this.codes = codes;
  }

  /** 인증번호 보내기(계약: post_auth_email_codes) */
  @PostMapping("/api/v1/auth/email-codes")
  @ResponseStatus(HttpStatus.ACCEPTED)
  EmailCodeResponse send(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @Valid @RequestBody EmailCodeRequest request,
      HttpServletRequest http) {
    return codes.send(request, http.getRemoteAddr());
  }

  /** 인증번호 확인(계약: post_auth_email_codes_verify) */
  @PostMapping("/api/v1/auth/email-codes/verify")
  EmailCodeVerifyResponse verify(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @Valid @RequestBody EmailCodeVerifyRequest request) {
    return codes.verify(request);
  }
}
