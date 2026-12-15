package dev.mlaa.foundation.auth.controller;

import dev.mlaa.foundation.auth.dto.CeremonyResponse;
import dev.mlaa.foundation.auth.dto.MeRenameDtos;
import dev.mlaa.foundation.auth.dto.MeResponse;
import dev.mlaa.foundation.auth.dto.PermissionsResponse;
import dev.mlaa.foundation.auth.dto.SessionCreateRequest;
import dev.mlaa.foundation.auth.dto.SessionResponse;
import dev.mlaa.foundation.auth.service.LoginStartLimiter;
import dev.mlaa.foundation.auth.service.PasskeyService;
import dev.mlaa.foundation.auth.service.WebSessionService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.SessionCookies;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 로그인 세션 — 패스키 로그인(시작 · 끝) · 로그아웃 · 내 계정 · 내 유효 권한 */
@RestController
@Validated
class WebSessionController {

  private final PasskeyService passkeys;
  private final LoginStartLimiter loginStarts;
  private final WebSessionService sessions;
  private final SessionCookies cookies;
  private final CsrfTokenRepository csrfTokens;

  WebSessionController(
      PasskeyService passkeys,
      LoginStartLimiter loginStarts,
      WebSessionService sessions,
      SessionCookies cookies,
      CsrfTokenRepository csrfTokens) {
    this.passkeys = passkeys;
    this.loginStarts = loginStarts;
    this.sessions = sessions;
    this.cookies = cookies;
    this.csrfTokens = csrfTokens;
  }

  /** 로그인 시작(계약: post_auth_sessions_options) — 출발지 한도를 넘으면 429와 다시 할 수 있는 때 */
  @PostMapping("/api/v1/auth/sessions/options")
  CeremonyResponse options(HttpServletRequest http, HttpServletResponse response) {
    long waitSeconds = loginStarts.waitSeconds(http.getRemoteAddr());
    if (waitSeconds > 0) {
      response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(waitSeconds));
      throw new MlaaException(ErrorCode.RATE_LIMITED, "로그인 시작 요청이 너무 잦습니다");
    }
    return passkeys.startLogin();
  }

  /** 로그인 끝(계약: post_auth_sessions) — 세션 값은 쿠키로만 나간다 */
  @PostMapping("/api/v1/auth/sessions")
  ResponseEntity<SessionResponse> login(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @Valid @RequestBody SessionCreateRequest request,
      HttpServletRequest http,
      HttpServletResponse response) {
    PasskeyService.LoggedIn loggedIn = passkeys.finishLogin(request);
    // 로그인 뒤에는 위조 방지 값을 바꾼다 — 화면은 다음 쓰기 전에 쿠키를 다시 읽는다
    csrfTokens.saveToken(null, http, response);
    return ResponseEntity.status(HttpStatus.CREATED)
        .header(HttpHeaders.SET_COOKIE, cookies.issue(loggedIn.token(), loggedIn.maxAgeSeconds()))
        .body(loggedIn.response());
  }

  /** 로그아웃(계약: delete_auth_sessions_current) */
  @DeleteMapping("/api/v1/auth/sessions/current")
  ResponseEntity<Void> logout(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      HttpServletRequest http,
      HttpServletResponse response) {
    sessions.revoke(current);
    csrfTokens.saveToken(null, http, response);
    return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookies.clear()).build();
  }

  /** 내 계정(계약: get_me) */
  @GetMapping("/api/v1/me")
  MeResponse me(@AuthenticationPrincipal CurrentAccount current) {
    return sessions.me(current);
  }

  /** 내 표시 이름 고치기(계약: patch_me) */
  @PatchMapping("/api/v1/me")
  MeRenameDtos.Result rename(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody MeRenameDtos.Request request) {
    return sessions.rename(
        current, request, RequestLedgerPort.Key.of(idempotencyKey, "patch_me", 200, request));
  }

  /** 내 유효 권한(계약: get_me_permissions) */
  @GetMapping("/api/v1/me/permissions")
  PermissionsResponse permissions(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "project_id", required = false) @Nullable UUID projectId) {
    return sessions.permissions(current, projectId);
  }
}
