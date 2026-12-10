package dev.mlaa.alm.planning.decision.controller;

import dev.mlaa.alm.planning.api.DecisionRequestDtos.AnswerResult;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Answers;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Close;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Form;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Page;
import dev.mlaa.alm.planning.decision.service.DecisionRequestService;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 결정 요청 — 올리기와 고치기는 기록 연산을 그대로 쓴다 */
@RestController
class DecisionRequestController {

  private final DecisionRequestService requests;

  DecisionRequestController(DecisionRequestService requests) {
    this.requests = requests;
  }

  /** 목록(계약: get_projects_project_id_judgment_items) */
  @GetMapping("/api/v1/projects/{projectId}/judgment-items")
  Page list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "status", required = false) @Nullable String status,
      @RequestParam(name = "blocks_id", required = false) @Nullable UUID blocksId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam MultiValueMap<String, String> parameters,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    // 값에 쉼표가 들 수 있어 filter는 나누지 않고 받은 그대로 읽는다
    return requests.list(
        current,
        projectId,
        status,
        blocksId,
        search,
        parameters.getOrDefault("filter", List.of()),
        page,
        size);
  }

  /** 선택 양식(계약: get_projects_project_id_judgment_form) */
  @GetMapping("/api/v1/projects/{projectId}/judgment-form")
  Form form(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("projectId") UUID projectId) {
    return requests.form(current, projectId);
  }

  /** 일괄 답(계약: post_projects_project_id_judgment_answers) */
  @PostMapping("/api/v1/projects/{projectId}/judgment-answers")
  AnswerResult answer(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @Valid @RequestBody Answers request) {
    return requests.answer(
        current,
        projectId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_projects_project_id_judgment_answers", 200, projectId, request));
  }

  /** 닫기와 다시 열기(계약: post_records_record_id_judgment_close) */
  @PostMapping("/api/v1/records/{recordId}/judgment-close")
  Saved close(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @Valid @RequestBody Close request) {
    return requests.close(
        current,
        recordId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_records_record_id_judgment_close", 200, recordId, request));
  }
}
