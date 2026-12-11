package dev.mlaa.foundation.auth.controller;

import dev.mlaa.foundation.auth.config.AgentOAuthProperties;
import dev.mlaa.foundation.auth.service.AgentGrantService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.web.filter.OncePerRequestFilter;

/** 인가 · 토큰 · 철회 요청의 1분 한도 — 출발지마다, 프로그램마다 */
final class AgentRateLimitFilter extends OncePerRequestFilter {

  private static final Set<String> LIMITED =
      Set.of("/api/oauth2/authorize", "/api/oauth2/token", "/api/oauth2/revoke");

  private final AgentGrantService grants;
  private final AgentOAuthProperties oauth;

  AgentRateLimitFilter(AgentGrantService grants, AgentOAuthProperties oauth) {
    this.grants = grants;
    this.oauth = oauth;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String path = request.getRequestURI().substring(request.getContextPath().length());
    if (LIMITED.contains(path)) {
      String endpoint = "agent" + path.substring(path.lastIndexOf('/'));
      String client = request.getParameter("client_id");
      boolean within =
          grants.within(endpoint + "/source", request.getRemoteAddr(), oauth.sourceLimit())
              && (client == null
                  || grants.within(endpoint + "/client", client, oauth.clientLimit()));
      if (!within) {
        response.setStatus(429);
        response.setHeader("Retry-After", "60");
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"temporarily_unavailable\"}");
        return;
      }
    }
    chain.doFilter(request, response);
  }
}
