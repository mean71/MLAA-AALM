package dev.mlaa.global.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * 에이전트 입구에 다른 출처의 Origin이 오면 403 — 브라우저의 다른 사이트가 입구를 부르지 못하게 한다. 머리가 없으면(프로그램) 지나간다. 거절은 다른 실패와 같은
 * 문제 응답(권한 없음)으로 낸다.
 */
final class AgentOriginFilter extends OncePerRequestFilter {

  private final String origin;
  private final HandlerExceptionResolver problems;

  AgentOriginFilter(String origin, HandlerExceptionResolver problems) {
    this.origin = origin;
    this.problems = problems;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String sent = request.getHeader("Origin");
    if (sent != null && !sent.equals(origin)) {
      ProblemResponses.send(
          problems,
          request,
          response,
          new AccessDeniedException("다른 출처"),
          HttpServletResponse.SC_FORBIDDEN);
      return;
    }
    chain.doFilter(request, response);
  }
}
