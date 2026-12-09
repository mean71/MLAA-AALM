package dev.mlaa.foundation.changerequest.controller;

import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Close;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Closed;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Page;
import dev.mlaa.foundation.changerequest.service.RecheckTargetService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 재확인 대상 — 프로젝트 목록 · 닫기 */
@RestController
@Validated
class RecheckTargetController {

  private final RecheckTargetService targets;

  RecheckTargetController(RecheckTargetService targets) {
    this.targets = targets;
  }

  /** 재확인 대상 목록(계약: get_projects_project_id_recheck_targets) */
  @GetMapping("/api/v1/projects/{projectId}/recheck-targets")
  Page list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "cause_rec_id", required = false) @Nullable UUID causeId,
      @RequestParam(name = "target_id", required = false) @Nullable UUID targetId,
      @RequestParam(name = "close", required = false) @Nullable String close,
      @RequestParam(name = "include_closed", defaultValue = "false") boolean includeClosed,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return targets.list(
        current,
        projectId,
        new RecheckTargetService.ListQuery(
            causeId, targetId, close, includeClosed, search, filter, sort, group, page, size));
  }

  /** 닫기 — 해결 유형 하나로 닫고 닫은 계정 · 때를 남긴다(계약: post_recheck_targets_close) */
  @PostMapping("/api/v1/recheck-targets/close")
  Closed close(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody Close request) {
    return targets.close(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_recheck_targets_close", 200, request));
  }
}
