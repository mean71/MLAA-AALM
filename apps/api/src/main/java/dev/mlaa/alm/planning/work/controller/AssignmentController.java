package dev.mlaa.alm.planning.work.controller;

import dev.mlaa.alm.planning.work.dto.AssignmentDtos.AssignmentView;
import dev.mlaa.alm.planning.work.dto.AssignmentDtos.Write;
import dev.mlaa.alm.planning.work.service.AssignmentService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/** 기록의 담당 — 읽기 · 정하기(바꾸기 · 풀기 포함) */
@RestController
@Validated
class AssignmentController {

  private final AssignmentService assignments;

  AssignmentController(AssignmentService assignments) {
    this.assignments = assignments;
  }

  /** 직접 담당과 보이는 담당(계약: get_records_record_id_assignment) */
  @GetMapping("/api/v1/records/{recordId}/assignment")
  AssignmentView get(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("recordId") UUID recordId) {
    return assignments.get(current, recordId);
  }

  /** 정하기 · 바꾸기 · 풀기 — 권한을 주지 않는다(계약: put_records_record_id_assignment) */
  @PutMapping("/api/v1/records/{recordId}/assignment")
  AssignmentView put(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestBody Write request) {
    return assignments.write(
        current,
        recordId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "put_records_record_id_assignment", 200, recordId, request));
  }
}
