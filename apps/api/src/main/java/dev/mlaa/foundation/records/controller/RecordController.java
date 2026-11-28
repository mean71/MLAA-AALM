package dev.mlaa.foundation.records.controller;

import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.foundation.records.service.RecordService;
import dev.mlaa.global.common.CurrentAccount;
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

/** 기록 — 만들기 · 고치기(새 버전) · 목록 · 상세 · 버전 목록, 그리고 요구 목록 */
@RestController
@Validated
class RecordController {

  private final RecordService records;

  RecordController(RecordService records) {
    this.records = records;
  }

  /** 기록 만들기(계약: post_projects_project_id_records) */
  @PostMapping("/api/v1/projects/{projectId}/records")
  @ResponseStatus(HttpStatus.CREATED)
  Saved create(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @Valid @RequestBody RecordCreate request) {
    return records.create(current, projectId, request, idempotencyKey);
  }

  /** 기록 고치기 — 새 버전(계약: put_records_record_id) */
  @PutMapping("/api/v1/records/{recordId}")
  Saved update(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @Valid @RequestBody RecordUpdate request) {
    return records.update(current, recordId, request, idempotencyKey);
  }

  /** 기록 목록(계약: get_projects_project_id_records) */
  @GetMapping("/api/v1/projects/{projectId}/records")
  RecordPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "kind", required = false) @Nullable String kind,
      @RequestParam(name = "include", required = false) @Nullable String include,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return records.list(current, projectId, kind, "lines".equals(include), page, size);
  }

  /** 요구 목록 — 요구와 수용 기준 줄 수(계약: get_projects_project_id_requirements) */
  @GetMapping("/api/v1/projects/{projectId}/requirements")
  RecordPage requirements(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "class", required = false) @Nullable String classification,
      @RequestParam(name = "area_id", required = false) @Nullable String areaId,
      @RequestParam(name = "release", required = false) @Nullable String release,
      @RequestParam(name = "moscow", required = false) @Nullable String moscow,
      @RequestParam(name = "state", required = false) @Nullable String state,
      @RequestParam(name = "include_discarded", defaultValue = "false") boolean includeDiscarded,
      @RequestParam(name = "only", required = false) @Nullable String only,
      @RequestParam(name = "include", required = false) @Nullable String include,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return records.requirements(
        current,
        projectId,
        classification,
        areaId,
        release,
        moscow,
        state,
        includeDiscarded,
        only,
        include,
        search,
        sort,
        page,
        size);
  }

  /** 기록 상세(계약: get_records_record_id) */
  @GetMapping("/api/v1/records/{recordId}")
  RecordView get(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("recordId") UUID recordId) {
    return records.get(current, recordId);
  }

  /** 버전 목록(계약: get_records_record_id_versions) */
  @GetMapping("/api/v1/records/{recordId}/versions")
  VersionPage versions(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("recordId") UUID recordId) {
    return records.versions(current, recordId);
  }
}
