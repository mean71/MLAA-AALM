package dev.mlaa.alm.planning.work.controller;

import dev.mlaa.alm.planning.work.dto.WorkDtos.DependencyCreate;
import dev.mlaa.alm.planning.work.dto.WorkDtos.DependencyCreated;
import dev.mlaa.alm.planning.work.dto.WorkDtos.DependencyEnd;
import dev.mlaa.alm.planning.work.dto.WorkDtos.DependencyEnded;
import dev.mlaa.alm.planning.work.dto.WorkDtos.NextWorkPage;
import dev.mlaa.alm.planning.work.dto.WorkDtos.WorkDependencyPage;
import dev.mlaa.alm.planning.work.dto.WorkDtos.WorkItemPage;
import dev.mlaa.alm.planning.work.dto.WorkDtos.WorkStatus;
import dev.mlaa.alm.planning.work.service.WorkDependencyService;
import dev.mlaa.alm.planning.work.service.WorkItemService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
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

/** 작업(WBS 요소) — 목록 · 의존 · 다음 작업 · 진행 상태. 만들기 · 고치기는 기록 연산이 한다 */
@RestController
@Validated
class WorkController {

  private final WorkItemService works;
  private final WorkDependencyService dependencies;

  WorkController(WorkItemService works, WorkDependencyService dependencies) {
    this.works = works;
    this.dependencies = dependencies;
  }

  /** 작업 목록(계약: get_projects_project_id_work_items) */
  @GetMapping("/api/v1/projects/{projectId}/work-items")
  WorkItemPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return works.list(current, projectId, search, filter, sort, page, size);
  }

  /** 다음 작업(계약: get_projects_project_id_next_work) */
  @GetMapping("/api/v1/projects/{projectId}/next-work")
  NextWorkPage next(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return works.next(current, projectId, page, size);
  }

  /** 작업 하나의 진행 상태와 기다리는 이유(계약: get_records_record_id_work_status) */
  @GetMapping("/api/v1/records/{recordId}/work-status")
  WorkStatus status(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("recordId") UUID recordId) {
    return works.status(current, recordId);
  }

  /** 작업 하나의 의존(계약: get_records_record_id_dependencies) */
  @GetMapping("/api/v1/records/{recordId}/dependencies")
  WorkDependencyPage dependencies(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "include_ended", defaultValue = "false") boolean includeEnded,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return dependencies.list(current, recordId, includeEnded, page, size);
  }

  /** 의존 잇기 — 이 작업(뒤 작업)이 앞 작업을 기다린다(계약: post_records_record_id_dependencies) */
  @PostMapping("/api/v1/records/{recordId}/dependencies")
  DependencyCreated link(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestBody DependencyCreate request) {
    return dependencies.link(
        current,
        recordId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_records_record_id_dependencies", 200, recordId, request));
  }

  /** 의존 끊기 — 지우지 않고 끊은 시각을 남긴다(계약: post_dependencies_dependency_id_end) */
  @PostMapping("/api/v1/dependencies/{dependencyId}/end")
  DependencyEnded end(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("dependencyId") UUID dependencyId,
      @RequestBody DependencyEnd request) {
    return dependencies.end(
        current,
        dependencyId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_dependencies_dependency_id_end", 200, dependencyId, request));
  }
}
