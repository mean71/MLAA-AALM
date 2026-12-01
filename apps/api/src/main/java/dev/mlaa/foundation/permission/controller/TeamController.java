package dev.mlaa.foundation.permission.controller;

import dev.mlaa.foundation.permission.dto.TeamDtos.Changed;
import dev.mlaa.foundation.permission.dto.TeamDtos.MembershipCreate;
import dev.mlaa.foundation.permission.dto.TeamDtos.TeamPage;
import dev.mlaa.foundation.permission.dto.TeamDtos.TeamWrite;
import dev.mlaa.foundation.permission.service.TeamService;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 팀 — 목록 · 만들기 · 고치기 · 구성원 넣기 */
@RestController
@Validated
class TeamController {

  private final TeamService teams;

  TeamController(TeamService teams) {
    this.teams = teams;
  }

  /** 팀 목록(계약: get_org_teams) */
  @GetMapping("/api/v1/org/teams")
  TeamPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "team_id", required = false) @Nullable UUID teamId,
      @RequestParam(name = "include_archived", defaultValue = "false") boolean includeArchived,
      @RequestParam(name = "include_left", defaultValue = "false") boolean includeLeft,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return teams.teams(
        current, teamId, includeArchived, includeLeft, search, filter, sort, group, page, size);
  }

  /** 팀 만들기(계약: post_org_teams) */
  @PostMapping("/api/v1/org/teams")
  @ResponseStatus(HttpStatus.CREATED)
  Changed create(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody TeamWrite request) {
    return teams.create(current, request);
  }

  /** 팀 고치기(계약: put_org_teams_team_id) */
  @PutMapping("/api/v1/org/teams/{teamId}")
  Changed update(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("teamId") UUID teamId,
      @Valid @RequestBody TeamWrite request) {
    return teams.update(current, teamId, request);
  }

  /** 팀 보관(계약: post_org_teams_team_id_archive) */
  @PostMapping("/api/v1/org/teams/{teamId}/archive")
  Changed archive(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("teamId") UUID teamId) {
    return teams.archive(current, teamId);
  }

  /** 팀에 구성원 넣기(계약: post_org_teams_team_id_memberships) */
  @PostMapping("/api/v1/org/teams/{teamId}/memberships")
  @ResponseStatus(HttpStatus.CREATED)
  Changed addMember(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("teamId") UUID teamId,
      @Valid @RequestBody MembershipCreate request) {
    return teams.addMember(current, teamId, request);
  }
}
