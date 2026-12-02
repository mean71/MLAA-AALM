package dev.mlaa.foundation.permission.controller;

import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.ActionPage;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.Preview;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.PreviewRequest;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.RoleCreate;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.RoleUpdate;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.RoleVersionOnly;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.Changed;
import dev.mlaa.foundation.permission.service.RoleDefinitionService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 행위 사전과 권한 역할 만들기 · 고치기 · 보관 · 되살리기 · 영향 미리 보기 */
@RestController
@Validated
class RoleDefinitionController {

  private final RoleDefinitionService roles;

  RoleDefinitionController(RoleDefinitionService roles) {
    this.roles = roles;
  }

  /** 행위 사전(계약: get_actions) */
  @GetMapping("/api/v1/actions")
  ActionPage actions(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "assignable", required = false) @Nullable Boolean assignable) {
    return roles.actions(current, assignable);
  }

  /** 역할 만들기(계약: post_org_roles) */
  @PostMapping("/api/v1/org/roles")
  @ResponseStatus(HttpStatus.CREATED)
  Changed create(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody RoleCreate request) {
    return roles.create(
        current, request, RequestLedgerPort.Key.of(idempotencyKey, "post_org_roles", 201, request));
  }

  /** 역할 고치기 — 새 버전(계약: put_org_roles_role_id) */
  @PutMapping("/api/v1/org/roles/{roleId}")
  Changed update(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("roleId") UUID roleId,
      @Valid @RequestBody RoleUpdate request) {
    return roles.update(
        current,
        roleId,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "put_org_roles_role_id", 200, roleId, request));
  }

  /** 역할 변경 영향 미리 보기(계약: post_org_roles_impact_preview) */
  @PostMapping("/api/v1/org/roles/impact-preview")
  Preview preview(
      @AuthenticationPrincipal CurrentAccount current, @Valid @RequestBody PreviewRequest request) {
    return roles.preview(current, request);
  }

  /** 역할 보관(계약: post_org_roles_role_id_archive) */
  @PostMapping("/api/v1/org/roles/{roleId}/archive")
  Changed archive(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("roleId") UUID roleId,
      @Valid @RequestBody RoleVersionOnly request) {
    return roles.archive(
        current,
        roleId,
        request.baseVersion(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_org_roles_role_id_archive", 200, roleId, request));
  }

  /** 보관한 역할 되살리기(계약: post_org_roles_role_id_restore) */
  @PostMapping("/api/v1/org/roles/{roleId}/restore")
  Changed restore(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("roleId") UUID roleId,
      @Valid @RequestBody RoleVersionOnly request) {
    return roles.restore(
        current,
        roleId,
        request.baseVersion(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_org_roles_role_id_restore", 200, roleId, request));
  }
}
