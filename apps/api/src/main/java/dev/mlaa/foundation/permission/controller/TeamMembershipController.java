package dev.mlaa.foundation.permission.controller;

import dev.mlaa.foundation.permission.dto.TeamDtos.Changed;
import dev.mlaa.foundation.permission.dto.TeamDtos.Empty;
import dev.mlaa.foundation.permission.service.TeamService;
import dev.mlaa.global.common.CurrentAccount;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/** 팀 소속 — 빼기 */
@RestController
@Validated
class TeamMembershipController {

  private final TeamService teams;

  TeamMembershipController(TeamService teams) {
    this.teams = teams;
  }

  /** 팀에서 빼기 — 뺀 때를 적고 줄은 남긴다(계약: post_org_team_memberships_membership_id_leave) */
  @PostMapping("/api/v1/org/team-memberships/{membershipId}/leave")
  Changed leave(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("membershipId") UUID membershipId,
      @RequestBody Empty request) {
    return teams.leave(current, membershipId);
  }
}
