package dev.mlaa.global.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.function.BooleanSupplier;
import org.springframework.http.HttpMethod;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * 에이전트 입구가 닫혔으면 이 사슬이 받는 요청 전부를 없는 경로와 같은 404 문제 응답으로 끝낸다 — 꺼졌다고 따로 알리지 않는다. 응답 머리 다음 · 위조 방지 앞에
 * 두어, 닫힌 동안 한도 셈 · 프로그램 확인 · 감사 기록이 생기지 않고 캐시 금지 머리는 그대로 붙는다. 열렸으면 그냥 지나간다. 열림은 요청마다 묻는다 — 닫는 동안 연결
 * · 토큰을 건드리지 않으므로 다시 열면 그대로 쓰인다.
 */
final class AgentEntryClosedFilter extends OncePerRequestFilter {

  private final BooleanSupplier open;
  private final HandlerExceptionResolver problems;

  AgentEntryClosedFilter(BooleanSupplier open, HandlerExceptionResolver problems) {
    this.open = open;
    this.problems = problems;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    if (open.getAsBoolean()) {
      chain.doFilter(request, response);
      return;
    }
    String path = request.getRequestURI().substring(request.getContextPath().length());
    problems.resolveException(
        request,
        response,
        null,
        new NoResourceFoundException(HttpMethod.valueOf(request.getMethod()), path, path));
  }
}
