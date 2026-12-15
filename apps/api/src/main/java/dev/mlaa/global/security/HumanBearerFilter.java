package dev.mlaa.global.security;

import dev.mlaa.global.port.AgentSecurityPort;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.InsufficientAuthenticationException;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * 사람 API는 접근 토큰을 받지 않는다 — Bearer가 오면 세션 쿠키가 함께 와도 401로 거절하고 남긴다. 거절은 다른 실패와 같은 문제 응답(로그인 필요)으로 낸다.
 */
final class HumanBearerFilter extends OncePerRequestFilter {

  private static final Logger log = LoggerFactory.getLogger(HumanBearerFilter.class);
  private static final String SCHEME = "Bearer ";

  private final AgentSecurityPort agents;
  private final HandlerExceptionResolver problems;

  HumanBearerFilter(AgentSecurityPort agents, HandlerExceptionResolver problems) {
    this.agents = agents;
    this.problems = problems;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String header = request.getHeader("Authorization");
    if (header == null || !header.regionMatches(true, 0, SCHEME, 0, SCHEME.length())) {
      chain.doFilter(request, response);
      return;
    }
    try {
      agents.bearerOnHumanApi(header.substring(SCHEME.length()).strip());
    } catch (RuntimeException e) {
      log.warn("사람 API에 온 접근 토큰을 남기지 못했다 — 예외 종류 {}", e.getClass().getName());
    }
    ProblemResponses.send(
        problems,
        request,
        response,
        new InsufficientAuthenticationException("사람 API에 온 접근 토큰"),
        HttpServletResponse.SC_UNAUTHORIZED);
  }
}
