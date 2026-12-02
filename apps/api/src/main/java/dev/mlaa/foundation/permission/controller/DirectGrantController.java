package dev.mlaa.foundation.permission.controller;

import dev.mlaa.foundation.permission.dto.DirectGrantDtos.DirectGrantCreate;
import dev.mlaa.foundation.permission.dto.DirectGrantDtos.DirectGrantRevoke;
import dev.mlaa.foundation.permission.dto.DirectGrantDtos.DirectGranted;
import dev.mlaa.foundation.permission.service.DirectGrantService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 계정에 직접 켜는 권한 — 켜기 · 끄기 */
@RestController
@Validated
class DirectGrantController {

  private final DirectGrantService grants;

  DirectGrantController(DirectGrantService grants) {
    this.grants = grants;
  }

  /** 계정에 행위 직접 켜기(계약: post_org_action_grants) */
  @PostMapping("/api/v1/org/action-grants")
  @ResponseStatus(HttpStatus.CREATED)
  DirectGranted grant(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody DirectGrantCreate request) {
    return grants.grant(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_org_action_grants", 201, request));
  }

  /** 직접 켠 행위 끄기(계약: post_org_action_grants_grant_id_revoke) */
  @PostMapping("/api/v1/org/action-grants/{grantId}/revoke")
  DirectGranted revoke(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("grantId") UUID grantId,
      @Valid @RequestBody DirectGrantRevoke request) {
    return grants.revoke(
        current,
        grantId,
        request.approvalId(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_org_action_grants_grant_id_revoke", 200, grantId, request));
  }
}
