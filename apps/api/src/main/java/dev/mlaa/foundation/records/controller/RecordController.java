package dev.mlaa.foundation.records.controller;

import dev.mlaa.foundation.records.dto.RecordDtos.AreaPage;
import dev.mlaa.foundation.records.dto.RecordDtos.BaseVersion;
import dev.mlaa.foundation.records.dto.RecordDtos.Comparison;
import dev.mlaa.foundation.records.dto.RecordDtos.Moved;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.dto.RecordDtos.ReferrerPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RequirementPage;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.foundation.records.service.RecordService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
    return records.create(
        current,
        projectId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_projects_project_id_records", 201, projectId, request));
  }

  /** 기록 고치기 — 새 버전(계약: put_records_record_id) */
  @PutMapping("/api/v1/records/{recordId}")
  Saved update(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @Valid @RequestBody RecordUpdate request) {
    return records.update(
        current,
        recordId,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "put_records_record_id", 200, recordId, request));
  }

  /** 지우기 — 휴지통으로 옮기거나 범위에서 뺀다(계약: post_records_record_id_delete) */
  @PostMapping("/api/v1/records/{recordId}/delete")
  Moved delete(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @Valid @RequestBody BaseVersion request) {
    return records.delete(
        current,
        recordId,
        request.baseVersion(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_records_record_id_delete", 200, recordId, request));
  }

  /** 복원 — 휴지통에서 꺼내거나 범위에서 뺀 것을 되돌린다(계약: post_records_record_id_restore) */
  @PostMapping("/api/v1/records/{recordId}/restore")
  Moved restore(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @Valid @RequestBody BaseVersion request) {
    return records.restore(
        current,
        recordId,
        request.baseVersion(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_records_record_id_restore", 200, recordId, request));
  }

  /** 이 기록을 가리키는 기록(계약: get_records_record_id_referrers) */
  @GetMapping("/api/v1/records/{recordId}/referrers")
  ReferrerPage referrers(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return records.referrers(current, recordId, page, size);
  }

  /** 기록 목록(계약: get_projects_project_id_records) */
  @GetMapping("/api/v1/projects/{projectId}/records")
  RecordPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "kind", required = false) @Nullable String kind,
      @RequestParam(name = "include", required = false) @Nullable String include,
      @RequestParam(name = "trash", defaultValue = "false") boolean trash,
      @RequestParam(name = "archived", required = false) @Nullable String archived,
      @RequestParam(name = "acc_id", required = false) @Nullable String accountId,
      @RequestParam(name = "target_id", required = false) @Nullable String targetId,
      @RequestParam(name = "class", required = false) @Nullable String classification,
      @RequestParam(name = "release", required = false) @Nullable String release,
      @RequestParam(name = "moscow", required = false) @Nullable String moscow,
      @RequestParam(name = "verify", required = false) @Nullable String verify,
      @RequestParam(name = "shown", required = false) @Nullable String shown,
      @RequestParam(name = "area", required = false) @Nullable String area,
      @RequestParam(name = "trashed_at", required = false) @Nullable String trashedAt,
      @RequestParam(name = "purged_at", required = false) @Nullable String purgedAt,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    Map<String, @Nullable String> unsupported = new LinkedHashMap<>();
    unsupported.put("archived", archived);
    unsupported.put("acc_id", accountId);
    unsupported.put("target_id", targetId);
    unsupported.put("class", classification);
    unsupported.put("release", release);
    unsupported.put("moscow", moscow);
    unsupported.put("verify", verify);
    unsupported.put("shown", shown);
    unsupported.put("area", area);
    unsupported.put("trashed_at", trashedAt);
    unsupported.put("purged_at", purgedAt);
    return records.list(
        current,
        projectId,
        kind,
        "lines".equals(include),
        trash,
        unsupported,
        search,
        filter,
        sort,
        group,
        page,
        size);
  }

  /** 요구 목록 — 요구와 수용 기준 줄 수(계약: get_projects_project_id_requirements) */
  @GetMapping("/api/v1/projects/{projectId}/requirements")
  RequirementPage requirements(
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
      @RequestParam(name = "size", defaultValue = "50") int size,
      @RequestParam(name = "rqa_area", required = false) @Nullable List<String> qualityAreas,
      @RequestParam(name = "parent_id", required = false) @Nullable UUID parentId) {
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
        size,
        qualityAreas == null ? List.of() : qualityAreas,
        parentId);
  }

  /** 기록 상세(계약: get_records_record_id) */
  @GetMapping("/api/v1/records/{recordId}")
  RecordView get(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "version", required = false) @Nullable @Min(1) Integer version) {
    return records.get(current, recordId, version);
  }

  /** 기능 영역 목록(계약: get_projects_project_id_requirement_areas) */
  @GetMapping("/api/v1/projects/{projectId}/requirement-areas")
  AreaPage areas(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "include_discarded", defaultValue = "false") boolean includeDiscarded,
      @RequestParam(name = "use", required = false) @Nullable String use) {
    return records.areas(current, projectId, includeDiscarded, use);
  }

  /** 두 판 비교(계약: get_records_record_id_versions_compare) */
  @GetMapping("/api/v1/records/{recordId}/versions/compare")
  Comparison compare(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "from_version") @Min(1) int fromVersion,
      @RequestParam(name = "to_version") @Min(1) int toVersion) {
    return records.compare(current, recordId, fromVersion, toVersion);
  }

  /** 버전 목록(계약: get_records_record_id_versions) */
  @GetMapping("/api/v1/records/{recordId}/versions")
  VersionPage versions(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "rec_id", required = false) @Nullable UUID versionRecordId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return records.versions(
        current, recordId, versionRecordId, search, filter, sort, group, page, size);
  }
}
