package dev.mlaa.foundation.account.controller;

import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountDetail;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountPage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.ActivationCodePage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Created;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Empty;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.LinkCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Linked;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberPage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberUpdate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Resend;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Resent;
import dev.mlaa.foundation.account.service.OrgAccountService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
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

/** 조직의 구성원 · 계정 — 등록 · 고치기 · 발급 · 연결 · 해제 · 폐기 · 활성화 코드 · 조회 */
@RestController
@Validated
class AccountController {

  private final OrgAccountService accounts;

  AccountController(OrgAccountService accounts) {
    this.accounts = accounts;
  }

  /** 구성원 등록(계약: post_org_members) */
  @PostMapping("/api/v1/org/members")
  @ResponseStatus(HttpStatus.CREATED)
  Created createMember(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody MemberCreate request) {
    return accounts.createMember(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_org_members", 201, request));
  }

  /** 구성원 고치기(계약: put_org_members_member_id) */
  @PutMapping("/api/v1/org/members/{memberId}")
  Created updateMember(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("memberId") UUID memberId,
      @Valid @RequestBody MemberUpdate request) {
    return accounts.updateMember(current, memberId, request);
  }

  /** 업무 계정 발급(계약: post_org_accounts) */
  @PostMapping("/api/v1/org/accounts")
  @ResponseStatus(HttpStatus.CREATED)
  Created issue(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody AccountCreate request) {
    return accounts.issueAccount(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_org_accounts", 201, request));
  }

  /** 계정에 구성원 연결 — 활성화 코드가 나온다(계약: post_org_accounts_account_id_link) */
  @PostMapping("/api/v1/org/accounts/{accountId}/link")
  @ResponseStatus(HttpStatus.CREATED)
  Linked link(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("accountId") UUID accountId,
      @Valid @RequestBody LinkCreate request) {
    return accounts.link(current, accountId, request);
  }

  /** 구성원 연결 해제(계약: post_org_accounts_account_id_unlink) */
  @PostMapping("/api/v1/org/accounts/{accountId}/unlink")
  Created unlink(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("accountId") UUID accountId,
      @RequestBody Empty request) {
    return accounts.unlink(current, accountId);
  }

  /** 계정 폐기(계약: post_org_accounts_account_id_retire) */
  @PostMapping("/api/v1/org/accounts/{accountId}/retire")
  Created retire(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("accountId") UUID accountId,
      @RequestBody Empty request) {
    return accounts.retire(current, accountId);
  }

  /** 그 계정의 활성화 코드 — 같은 권한의 관리자 누구나(계약: get_org_accounts_account_id_activation_codes) */
  @GetMapping("/api/v1/org/accounts/{accountId}/activation-codes")
  ActivationCodePage activationCodes(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("accountId") UUID accountId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return accounts.activationCodes(current, accountId, search, filter, sort, group, page, size);
  }

  /** 활성화 코드 철회(계약: post_org_activation_codes_code_id_revoke) */
  @PostMapping("/api/v1/org/activation-codes/{codeId}/revoke")
  Created revokeCode(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("codeId") UUID codeId,
      @RequestBody Empty request) {
    return accounts.revokeCode(current, codeId);
  }

  /** 활성화 코드 다시 보내기(계약: post_org_activation_codes_code_id_resend) */
  @PostMapping("/api/v1/org/activation-codes/{codeId}/resend")
  Resent resendCode(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("codeId") UUID codeId,
      @RequestBody Resend request) {
    return accounts.resendCode(current, codeId, request);
  }

  /** 계정 목록(계약: get_org_accounts) */
  @GetMapping("/api/v1/org/accounts")
  AccountPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return accounts.accounts(current, search, filter, sort, group, page, size);
  }

  /** 구성원 목록 — 계정에 이을 사람 고르기(계약: get_org_members) */
  @GetMapping("/api/v1/org/members")
  MemberPage members(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return accounts.members(current, search, page, size);
  }

  /** 계정 상세(계약: get_org_accounts_account_id) */
  @GetMapping("/api/v1/org/accounts/{accountId}")
  AccountDetail detail(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("accountId") UUID accountId) {
    return accounts.account(current, accountId);
  }
}
