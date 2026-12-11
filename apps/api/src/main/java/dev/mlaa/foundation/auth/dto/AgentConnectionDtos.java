package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 에이전트 연결 목록 · 끊기의 응답 */
public final class AgentConnectionDtos {

  private AgentConnectionDtos() {}

  /**
   * 연결 목록 한 번의 응답.
   *
   * @param mcpUrl 이 프로젝트의 연결 주소 — 입구가 꺼져 있으면 없음
   */
  public record Page(@JsonProperty("mcp_url") @Nullable String mcpUrl, List<Item> items) {}

  public record Item(
      UUID id,
      String name,
      @JsonProperty("client_name") String clientName,
      @JsonProperty("scope_write") boolean scopeWrite,
      @JsonProperty("connected_at") OffsetDateTime connectedAt,
      String state,
      @JsonProperty("revoked_at") @Nullable OffsetDateTime revokedAt) {}

  public record Disconnected(UUID id) {}
}
