package dev.mlaa.foundation.records.controller;

import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchRequest;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchResult;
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
import dev.mlaa.foundation.records.dto.RecordDtos.RevertTo;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.foundation.records.service.RecordBatchService;
import dev.mlaa.foundation.records.service.RecordQueryService;
import dev.mlaa.foundation.records.service.RecordService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
  /** 가리키는 기록 목록의 쪽 크기 — 계약의 값 */
  private static final Set<Integer> REFERRER_SIZES = Set.of(25, 50, 100);

  private final RecordService records;
  private final RecordQueryService queries;
  private final RecordBatchService batches;

  RecordController(RecordService records, RecordQueryService queries, RecordBatchService batches) {
    this.records = records;
    this.queries = queries;
    this.batches = batches;
  }

  /** 여러 기록 한 처리(계약: post_projects_project_id_records_batch) — 201이어도 건마다 결과를 본다 */
  @PostMapping("/api/v1/projects/{projectId}/records:batch")
  @ResponseStatus(HttpStatus.CREATED)
  BatchResult batch(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @Valid @RequestBody BatchRequest request) {
    return batches.write(
        current,
        projectId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_projects_project_id_records_batch", 201, projectId, request));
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

  /** 이 판으로 되돌리기 — 지난 버전의 내용으로 새 버전을 쌓는다(계약: post_records_record_id_revert) */
  @PostMapping("/api/v1/records/{recordId}/revert")
  Saved revert(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @Valid @RequestBody RevertTo request) {
    return records.revert(
        current,
        recordId,
        request.baseVersion(),
        request.toVersion(),
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_records_record_id_revert", 200, recordId, request));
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
      @RequestParam(name = "to_id", required = false) @Nullable UUID toId,
      @RequestParam(name = "ended_at", required = false) @Nullable String endedAt,
      @RequestParam(name = "target_id", required = false) @Nullable UUID targetId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    unsupportedCondition("/to_id", toId);
    unsupportedCondition("/ended_at", endedAt);
    unsupportedCondition("/target_id", targetId);
    if (page < 1 || !REFERRER_SIZES.contains(size)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "쪽 · 쪽 크기의 값이 맞지 않습니다");
    }
    return queries.referrers(
        current, recordId, ListConditions.of(search, filter, sort, group, page, size, Set.of()));
  }

  /** 아직 받지 않는 조건 — 조용히 무시하면 거른 것처럼 보이므로 거부한다 */
  private static void unsupportedCondition(String field, @Nullable Object value) {
    if (value != null) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, field, "아직 받지 않는 조건입니다");
    }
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
    return queries.list(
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
    return queries.get(current, recordId, version);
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
    return queries.compare(current, recordId, fromVersion, toVersion);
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
    return queries.versions(
        current, recordId, versionRecordId, search, filter, sort, group, page, size);
  }
}
