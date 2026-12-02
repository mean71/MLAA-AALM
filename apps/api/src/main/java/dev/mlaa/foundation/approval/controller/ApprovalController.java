package dev.mlaa.foundation.approval.controller;

import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalCreate;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalPage;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.Approved;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.Challenge;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ChallengeCreate;
import dev.mlaa.foundation.approval.service.ApprovalService;
import dev.mlaa.global.common.CurrentAccount;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 사람 승인 — 승인 화면 열기(도전값) · 승인(패스키 재확인) · 승인 목록 */
@RestController
@Validated
class ApprovalController {

  private final ApprovalService approvals;

  ApprovalController(ApprovalService approvals) {
    this.approvals = approvals;
  }

  /** 승인 화면을 열 때 도전값을 만든다(계약: post_approval_challenges) */
  @PostMapping("/api/v1/approval-challenges")
  @ResponseStatus(HttpStatus.CREATED)
  Challenge open(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody ChallengeCreate request) {
    return approvals.open(current, request);
  }

  /** 승인(계약: post_approvals) */
  @PostMapping("/api/v1/approvals")
  @ResponseStatus(HttpStatus.CREATED)
  Approved approve(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody ApprovalCreate request) {
    return approvals.approve(current, request);
  }

  /** 그 기록의 승인 목록(계약: get_approvals) */
  @GetMapping("/api/v1/approvals")
  ApprovalPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam("target_id") UUID targetId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return approvals.list(current, targetId, search, filter, sort, group, page, size);
  }
}
