package dev.mlaa.foundation.auth.controller;

import dev.mlaa.foundation.auth.dto.ActivationCheck;
import dev.mlaa.foundation.auth.dto.CeremonyResponse;
import dev.mlaa.foundation.auth.dto.PasskeyOptionsRequest;
import dev.mlaa.foundation.auth.dto.PasskeyRegisterRequest;
import dev.mlaa.foundation.auth.dto.PasskeyRegisterResponse;
import dev.mlaa.foundation.auth.service.PasskeyService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 확인 수단 — 패스키 등록(로그인 전: 가입 · 첫 접속 화면) */
@RestController
@Validated
class AuthMethodController {

  private final PasskeyService passkeys;

  AuthMethodController(PasskeyService passkeys) {
    this.passkeys = passkeys;
  }

  /** 활성화 코드 확인 — 첫 접속 화면의 첫 단계(계약: post_auth_activation_check) */
  @PostMapping("/api/v1/auth/activation/check")
  ActivationCheck.Response check(@Valid @RequestBody ActivationCheck.Request request) {
    return passkeys.checkActivation(request.activationCode());
  }

  /** 패스키 등록 시작(계약: post_auth_passkeys_options) */
  @PostMapping("/api/v1/auth/passkeys/options")
  CeremonyResponse options(@Valid @RequestBody PasskeyOptionsRequest request) {
    return passkeys.startRegistration(request.activationCode());
  }

  /** 패스키 등록 끝(계약: post_auth_passkeys) */
  @PostMapping("/api/v1/auth/passkeys")
  @ResponseStatus(HttpStatus.CREATED)
  PasskeyRegisterResponse register(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @Valid @RequestBody PasskeyRegisterRequest request) {
    return passkeys.finishRegistration(request);
  }
}
