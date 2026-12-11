package dev.mlaa.agent.mcp;

import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.ConnectionResolver;
import dev.mlaa.foundation.auth.token.AgentAccess;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 요청의 Bearer 접근 토큰으로 연결을 확인한다 — 세션 쿠키는 보지 않는다 */
@Component
class TokenConnectionResolver implements ConnectionResolver {

  private static final String SCHEME = "Bearer ";

  private final AgentAccess access;

  TokenConnectionResolver(AgentAccess access) {
    this.access = access;
  }

  @Override
  public String challenge(UUID projectId) {
    return access.challenge(projectId);
  }

  @Override
  public @Nullable AgentConnection resolve(UUID projectId, HttpServletRequest request) {
    String header = request.getHeader("Authorization");
    if (header == null || !header.regionMatches(true, 0, SCHEME, 0, SCHEME.length())) {
      return null;
    }
    String token = header.substring(SCHEME.length()).strip();
    if (token.isEmpty() || token.length() > 200) {
      return null;
    }
    AgentAccess.Granted granted = access.resolve(token, projectId);
    return granted == null
        ? null
        : new AgentConnection(granted.account(), projectId, granted.writeAllowed());
  }
}
