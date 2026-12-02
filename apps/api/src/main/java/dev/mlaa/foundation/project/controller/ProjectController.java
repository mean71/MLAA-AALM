package dev.mlaa.foundation.project.controller;

import dev.mlaa.foundation.project.dto.ProjectDtos.Created;
import dev.mlaa.foundation.project.dto.ProjectDtos.MemberPage;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectCreate;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectPage;
import dev.mlaa.foundation.project.service.ProjectService;
import dev.mlaa.global.common.CurrentAccount;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 프로젝트 — 만들기 · 목록 · 볼 수 있는 사람 */
@RestController
@Validated
class ProjectController {

  private final ProjectService projects;

  ProjectController(ProjectService projects) {
    this.projects = projects;
  }

  /** 프로젝트 목록(계약: get_projects) */
  @GetMapping("/api/v1/projects")
  ProjectPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return projects.list(current, search, filter, sort, group, page, size);
  }

  /** 프로젝트 만들기(계약: post_projects) */
  @PostMapping("/api/v1/projects")
  @ResponseStatus(HttpStatus.CREATED)
  Created create(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody ProjectCreate request) {
    return projects.create(current, request);
  }

  /** 프로젝트를 볼 수 있는 사람(계약: get_projects_project_id_members) */
  @GetMapping("/api/v1/projects/{projectId}/members")
  MemberPage members(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("projectId") UUID projectId) {
    return projects.members(current, projectId);
  }
}
