package dev.mlaa.foundation.auth.controller;

import dev.mlaa.foundation.auth.config.AgentOAuthProperties;
import dev.mlaa.foundation.auth.dto.AgentConnectionDtos;
import dev.mlaa.foundation.auth.service.AgentGrantService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/** 내 에이전트 연결 — 책임 계정 본인이 보고 끊는다. 맺기는 동의 화면이 한다 */
@RestController
@Validated
class AgentConnectionController {

  private final AgentGrantService grants;
  private final AgentOAuthProperties oauth;
  private final boolean entryOpen;

  AgentConnectionController(
      AgentGrantService grants,
      AgentOAuthProperties oauth,
      @Value("${mlaa.agent.mcp.enabled:false}") boolean entryOpen) {
    this.grants = grants;
    this.oauth = oauth;
    this.entryOpen = entryOpen;
  }

  /** 내 연결 목록(계약: get_projects_project_id_agent_connections) */
  @GetMapping("/api/v1/projects/{projectId}/agent-connections")
  AgentConnectionDtos.Page list(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("projectId") UUID projectId) {
    return new AgentConnectionDtos.Page(
        entryOpen ? oauth.audience(projectId) : null,
        grants.connections(current, projectId).stream()
            .map(row ->
                new AgentConnectionDtos.Item(
                    row.id(),
                    row.name(),
                    row.clientName(),
                    row.scopeWrite(),
                    row.connectedAt(),
                    row.state(),
                    row.revokedAt()))
            .toList());
  }

  /** 연결 끊기(계약: post_projects_project_id_agent_connections_connection_id_disconnect) */
  @PostMapping("/api/v1/projects/{projectId}/agent-connections/{connectionId}/disconnect")
  AgentConnectionDtos.Disconnected disconnect(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @PathVariable("connectionId") UUID connectionId) {
    return grants.disconnect(
        current,
        projectId,
        connectionId,
        RequestLedgerPort.Key.of(
            idempotencyKey,
            "post_projects_project_id_agent_connections_connection_id_disconnect",
            200,
            projectId,
            connectionId));
  }
}
