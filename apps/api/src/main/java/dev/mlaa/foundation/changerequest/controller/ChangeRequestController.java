package dev.mlaa.foundation.changerequest.controller;

import dev.mlaa.foundation.changerequest.api.ChangeRequests.ListQuery;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Apply;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Changed;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Create;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Page;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Reject;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.View;
import dev.mlaa.foundation.changerequest.service.ChangeRequestService;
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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 변경 요청 — 올리기 · 목록 · 상세 · 반영 · 반려 */
@RestController
@Validated
class ChangeRequestController {

  private final ChangeRequestService requests;

  ChangeRequestController(ChangeRequestService requests) {
    this.requests = requests;
  }

  /** 변경 요청 올리기(계약: post_projects_project_id_change_requests) */
  @PostMapping("/api/v1/projects/{projectId}/change-requests")
  @ResponseStatus(HttpStatus.CREATED)
  Changed create(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @Valid @RequestBody Create request) {
    return requests.create(
        current,
        projectId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_projects_project_id_change_requests", 201, projectId, request));
  }

  /** 변경 요청 목록(계약: get_projects_project_id_change_requests) */
  @GetMapping("/api/v1/projects/{projectId}/change-requests")
  Page list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "kind", required = false) @Nullable String kind,
      @RequestParam(name = "target_id", required = false) @Nullable UUID targetId,
      @RequestParam(name = "status", required = false) @Nullable String status,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return requests.list(
        current,
        projectId,
        new ListQuery(kind, targetId, status, search, filter, sort, group, page, size));
  }

  /** 변경 요청 상세(계약: get_change_requests_change_request_id) */
  @GetMapping("/api/v1/change-requests/{id}")
  View get(@AuthenticationPrincipal CurrentAccount current, @PathVariable("id") UUID id) {
    return requests.get(current, id);
  }

  /** 반영 — 받은 승인으로 대상마다 새 버전을 만든다(계약: post_change_requests_change_request_id_apply) */
  @PostMapping("/api/v1/change-requests/{id}/apply")
  Changed apply(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("id") UUID id,
      @Valid @RequestBody Apply request) {
    return requests.applyRequest(
        current,
        id,
        request.approvalId(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_change_requests_change_request_id_apply", 200, id, request));
  }

  /** 반려(계약: post_change_requests_change_request_id_reject) */
  @PostMapping("/api/v1/change-requests/{id}/reject")
  Changed reject(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("id") UUID id,
      @RequestBody(required = false) @Nullable Reject request) {
    return requests.reject(
        current,
        id,
        request == null ? null : request.rejectReason(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_change_requests_change_request_id_reject", 200, id, request));
  }
}
