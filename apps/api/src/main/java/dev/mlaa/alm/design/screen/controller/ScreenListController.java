package dev.mlaa.alm.design.screen.controller;

import dev.mlaa.alm.design.screen.dto.ScreenListDtos.ScreenListPage;
import dev.mlaa.alm.design.screen.service.ScreenListService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 화면 목록 — 읽기만 */
@RestController
class ScreenListController {

  private final ScreenListService screens;

  ScreenListController(ScreenListService screens) {
    this.screens = screens;
  }

  /** 프로젝트의 화면 목록(계약: get_projects_project_id_screens) */
  @GetMapping("/api/v1/projects/{projectId}/screens")
  ScreenListPage screens(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "page_kind", required = false) @Nullable String pageKind,
      @RequestParam(name = "state", required = false) @Nullable String state,
      @RequestParam(name = "only", required = false) @Nullable String only,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return screens.screens(current, projectId, search, pageKind, state, only, sort, page, size);
  }
}
