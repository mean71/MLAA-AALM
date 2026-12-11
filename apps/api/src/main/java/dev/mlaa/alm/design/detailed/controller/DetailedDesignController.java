package dev.mlaa.alm.design.detailed.controller;

import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzMatrix;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.DetailedDesignSummary;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.ModuleSpec;
import dev.mlaa.alm.design.detailed.service.DetailedDesignService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 상세 설계 현황 · 모듈 명세 · 권한 매트릭스 읽기 — 목록 · 하나 · 쓰기는 기록 연산을 그대로 쓴다 */
@RestController
class DetailedDesignController {

  private final DetailedDesignService designs;

  DetailedDesignController(DetailedDesignService designs) {
    this.designs = designs;
  }

  /** 상세 설계 현황(계약: get_projects_project_id_detailed_design_summary) */
  @GetMapping("/api/v1/projects/{projectId}/detailed-design/summary")
  DetailedDesignSummary summary(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("projectId") UUID projectId) {
    return designs.summary(current, projectId);
  }

  /** 모듈 명세(계약: get_projects_project_id_detailed_design_modules_module_id) */
  @GetMapping("/api/v1/projects/{projectId}/detailed-design/modules/{moduleId}")
  ModuleSpec module(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @PathVariable("moduleId") UUID moduleId) {
    return designs.moduleSpec(current, projectId, moduleId);
  }

  /** 권한 매트릭스(계약: get_projects_project_id_authz_designs_matrix) */
  @GetMapping("/api/v1/projects/{projectId}/authz-designs/matrix")
  AuthzMatrix matrix(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "record_id", required = false) @Nullable UUID recordId) {
    return designs.authzMatrix(current, projectId, recordId);
  }
}
