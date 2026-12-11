package dev.mlaa.global.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.web.filter.OncePerRequestFilter;

/** 에이전트 입구에 다른 출처의 Origin이 오면 403 — 브라우저의 다른 사이트가 입구를 부르지 못하게 한다. 머리가 없으면(프로그램) 지나간다. */
final class AgentOriginFilter extends OncePerRequestFilter {

  private final String origin;

  AgentOriginFilter(String origin) {
    this.origin = origin;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String sent = request.getHeader("Origin");
    if (sent != null && !sent.equals(origin)) {
      response.setStatus(HttpServletResponse.SC_FORBIDDEN);
      return;
    }
    chain.doFilter(request, response);
  }
}
