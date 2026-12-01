package dev.mlaa.foundation.permission.controller;

import dev.mlaa.foundation.permission.dto.RoleGrantDtos.Changed;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantCreate;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantPage;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantReplace;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.GrantRevoke;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.RolePage;
import dev.mlaa.foundation.permission.service.RoleGrantService;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 역할과 역할 할당 — 역할 목록 · 주기 · 회수 · 할당 목록 */
@RestController
@Validated
class RoleGrantController {

  private final RoleGrantService grants;

  RoleGrantController(RoleGrantService grants) {
    this.grants = grants;
  }

  /** 역할 목록(계약: get_org_roles) */
  @GetMapping("/api/v1/org/roles")
  RolePage roles(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "include_archived", defaultValue = "false") boolean includeArchived) {
    return grants.roles(current, includeArchived);
  }

  /** 역할 할당 목록(계약: get_org_role_grants) */
  @GetMapping("/api/v1/org/role-grants")
  GrantPage list(@AuthenticationPrincipal CurrentAccount current) {
    return grants.grants(current);
  }

  /** 역할 할당(계약: post_org_role_grants) */
  @PostMapping("/api/v1/org/role-grants")
  @ResponseStatus(HttpStatus.CREATED)
  Changed grant(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody GrantCreate request) {
    return grants.grant(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_org_role_grants", 201, request));
  }

  /** 역할 할당 회수(계약: post_org_role_grants_grant_id_revoke) */
  @PostMapping("/api/v1/org/role-grants/{grantId}/revoke")
  Changed revoke(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("grantId") UUID grantId,
      @Valid @RequestBody GrantRevoke request) {
    return grants.revoke(
        current,
        grantId,
        request.approvalId(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_org_role_grants_grant_id_revoke", 200, grantId, request));
  }

  @PostMapping("/api/v1/org/role-grants/{grantId}/replace")
  Changed replace(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("grantId") UUID grantId,
      @Valid @RequestBody GrantReplace request) {
    return grants.replace(
        current,
        grantId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_org_role_grants_grant_id_replace", 200, grantId, request));
  }
}
