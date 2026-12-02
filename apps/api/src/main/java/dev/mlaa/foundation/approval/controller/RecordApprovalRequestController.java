package dev.mlaa.foundation.approval.controller;

import dev.mlaa.foundation.approval.dto.RecordApprovalRequestDtos.Create;
import dev.mlaa.foundation.approval.dto.RecordApprovalRequestDtos.Item;
import dev.mlaa.foundation.approval.dto.RecordApprovalRequestDtos.Page;
import dev.mlaa.foundation.approval.dto.RecordApprovalRequestDtos.RecordPage;
import dev.mlaa.foundation.approval.service.RecordApprovalRequestService;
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

/** 결재 요청 — 올리기 · 결재할 일 */
@RestController
@Validated
class RecordApprovalRequestController {

  private final RecordApprovalRequestService requests;

  RecordApprovalRequestController(RecordApprovalRequestService requests) {
    this.requests = requests;
  }

  /** 결재 요청 올리기(계약: post_records_record_id_approval_requests) */
  @PostMapping("/api/v1/records/{recordId}/approval-requests")
  @ResponseStatus(HttpStatus.CREATED)
  Item create(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @Valid @RequestBody Create request) {
    return requests.create(
        current,
        recordId,
        request.targetVersion(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_records_record_id_approval_requests", 201, recordId, request));
  }

  /** 기록 하나의 열린 결재 요청 — 그 기록을 볼 수 있는 사람(계약: get_records_record_id_approval_requests) */
  @GetMapping("/api/v1/records/{recordId}/approval-requests")
  RecordPage onRecord(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("recordId") UUID recordId) {
    return requests.onRecord(current, recordId);
  }

  /** 결재할 일 — 내가 승인할 수 있는 열린 결재 요청(계약: get_projects_project_id_approval_requests) */
  @GetMapping("/api/v1/projects/{projectId}/approval-requests")
  Page open(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return requests.open(current, projectId, page, size);
  }
}
