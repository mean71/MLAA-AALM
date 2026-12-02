package dev.mlaa.foundation.account.controller;

import dev.mlaa.foundation.account.dto.SignupGateResponse;
import dev.mlaa.foundation.account.dto.SignupRequest;
import dev.mlaa.foundation.account.dto.SignupResponse;
import dev.mlaa.foundation.account.service.SignupGateService;
import dev.mlaa.foundation.account.service.SignupService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 가입 — 로그인 전 화면이 부른다 */
@RestController
@Validated
class SignupController {

  private final SignupGateService gates;
  private final SignupService signups;

  SignupController(SignupGateService gates, SignupService signups) {
    this.gates = gates;
    this.signups = signups;
  }

  /** 가입(계약: post_auth_signup) */
  @PostMapping("/api/v1/auth/signup")
  @ResponseStatus(HttpStatus.CREATED)
  SignupResponse signup(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @Valid @RequestBody SignupRequest request) {
    return signups.signup(request);
  }

  /** 가입 문의 지금 상태(계약: get_public_signup_gate) */
  @GetMapping("/api/v1/public/signup-gate")
  SignupGateResponse signupGate() {
    return gates.current();
  }
}
