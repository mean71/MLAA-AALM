package dev.mlaa.alm.design.architecture.controller;

import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Drivers;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Structure;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.View;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Stack;
import dev.mlaa.alm.design.architecture.service.ArchitectureService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 아키텍처 뷰 · 드라이버 조회 — 쓰기는 기록 연산을 그대로 쓴다 */
@RestController
class ArchitectureController {

  private final ArchitectureService architecture;

  ArchitectureController(ArchitectureService architecture) {
    this.architecture = architecture;
  }

  /** 아키텍처 뷰(계약: get_projects_project_id_architecture_views_view) */
  @GetMapping("/api/v1/projects/{projectId}/architecture/views/{view}")
  View view(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @PathVariable("view") String view,
      @RequestParam(name = "env", required = false) @Nullable String env) {
    return architecture.view(current, projectId, view, env);
  }

  /** 아키텍처 드라이버(계약: get_projects_project_id_architecture_drivers) */
  @GetMapping("/api/v1/projects/{projectId}/architecture/drivers")
  Drivers drivers(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("projectId") UUID projectId) {
    return architecture.drivers(current, projectId);
  }

  /** 코드 구조 — 패키지 구조의 요소와 허용 의존(계약: get_projects_project_id_architecture_structure) */
  @GetMapping("/api/v1/projects/{projectId}/architecture/structure")
  Structure structure(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "container", required = false) @Nullable UUID container) {
    return architecture.structure(current, projectId, container);
  }

  /** 기술 선택 목록과 꼭 적는 항목의 셈(계약: get_projects_project_id_architecture_stack) */
  @GetMapping("/api/v1/projects/{projectId}/architecture/stack")
  Stack stack(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("projectId") UUID projectId) {
    return architecture.stack(current, projectId);
  }
}
