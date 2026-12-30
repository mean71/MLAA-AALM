package dev.mlaa.alm.planning.requirement.controller;

import dev.mlaa.alm.planning.api.RequirementDtos.AreaPage;
import dev.mlaa.alm.planning.api.RequirementDtos.RequirementPage;
import dev.mlaa.alm.planning.requirement.service.RequirementQueryService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 요구 목록 · 기능 영역 목록 — 쓰기는 기록 연산을 그대로 쓴다 */
@RestController
@Validated
class RequirementController {

  private final RequirementQueryService requirements;

  RequirementController(RequirementQueryService requirements) {
    this.requirements = requirements;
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
    return requirements.requirements(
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

  /** 기능 영역 목록(계약: get_projects_project_id_requirement_areas) */
  @GetMapping("/api/v1/projects/{projectId}/requirement-areas")
  AreaPage areas(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "include_discarded", defaultValue = "false") boolean includeDiscarded,
      @RequestParam(name = "use", required = false) @Nullable String use) {
    return requirements.areas(current, projectId, includeDiscarded, use);
  }
}
