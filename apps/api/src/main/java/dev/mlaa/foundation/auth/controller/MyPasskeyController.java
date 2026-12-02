package dev.mlaa.foundation.auth.controller;

import dev.mlaa.foundation.auth.dto.CeremonyResponse;
import dev.mlaa.foundation.auth.dto.MyPasskeyDtos;
import dev.mlaa.foundation.auth.service.PasskeyService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 내 패스키 — 로그인한 본인이 자기 계정의 패스키를 보고 더하고 지운다(보안 설정) */
@RestController
@Validated
class MyPasskeyController {

  private final PasskeyService passkeys;

  MyPasskeyController(PasskeyService passkeys) {
    this.passkeys = passkeys;
  }

  /** 내 패스키 목록(계약: get_me_passkeys) */
  @GetMapping("/api/v1/me/passkeys")
  MyPasskeyDtos.Page list(@AuthenticationPrincipal CurrentAccount current) {
    return passkeys.myPasskeys(current);
  }

  /** 패스키 더하기의 시작(계약: post_me_passkeys_options) */
  @PostMapping("/api/v1/me/passkeys/options")
  CeremonyResponse options(@AuthenticationPrincipal CurrentAccount current) {
    return passkeys.startAdding(current);
  }

  /** 패스키 더하기의 끝(계약: post_me_passkeys) */
  @PostMapping("/api/v1/me/passkeys")
  @ResponseStatus(HttpStatus.CREATED)
  MyPasskeyDtos.Added add(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody MyPasskeyDtos.AddRequest request) {
    return passkeys.finishAdding(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_me_passkeys", 201, request));
  }

  /** 패스키 지우기(계약: post_me_passkeys_authenticator_id_remove) */
  @PostMapping("/api/v1/me/passkeys/{authenticatorId}/remove")
  MyPasskeyDtos.Removed remove(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("authenticatorId") UUID authenticatorId,
      @Valid @RequestBody MyPasskeyDtos.RemoveRequest request) {
    return passkeys.remove(
        current,
        authenticatorId,
        request.approvalId(),
        RequestLedgerPort.Key.of(
            idempotencyKey,
            "post_me_passkeys_authenticator_id_remove",
            200,
            authenticatorId,
            request));
  }
}
