package dev.mlaa.foundation.account.controller;

import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountDetail;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountPage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Created;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.LinkCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Linked;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberCreate;
import dev.mlaa.foundation.account.service.OrgAccountService;
import dev.mlaa.global.common.CurrentAccount;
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

/** 조직의 구성원 · 계정 — 등록 · 발급 · 연결 · 조회 */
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
    return accounts.createMember(current, request);
  }

  /** 업무 계정 발급(계약: post_org_accounts) */
  @PostMapping("/api/v1/org/accounts")
  @ResponseStatus(HttpStatus.CREATED)
  Created issue(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody AccountCreate request) {
    return accounts.issueAccount(current, request);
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

  /** 계정 목록(계약: get_org_accounts) */
  @GetMapping("/api/v1/org/accounts")
  AccountPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return accounts.accounts(current, page, size);
  }

  /** 계정 상세(계약: get_org_accounts_account_id) */
  @GetMapping("/api/v1/org/accounts/{accountId}")
  AccountDetail detail(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("accountId") UUID accountId) {
    return accounts.account(current, accountId);
  }
}
