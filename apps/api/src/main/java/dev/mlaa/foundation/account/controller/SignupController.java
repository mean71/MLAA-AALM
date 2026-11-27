package dev.mlaa.foundation.account.controller;

import dev.mlaa.foundation.account.dto.SignupGateResponse;
import dev.mlaa.foundation.account.service.SignupGateService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 가입 — 로그인 전 화면이 부른다 */
@RestController
class SignupController {

  private final SignupGateService gates;

  SignupController(SignupGateService gates) {
    this.gates = gates;
  }

  /** 가입 문의 지금 상태(계약: get_public_signup_gate) */
  @GetMapping("/api/v1/public/signup-gate")
  SignupGateResponse signupGate() {
    return gates.current();
  }
}
