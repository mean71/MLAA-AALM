package dev.mlaa.global.web;

import dev.mlaa.global.common.LogFields;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 요청 맥락의 첫 칸 — 요청마다 번호를 붙인다. 응답 머리와 그 요청의 모든 로그 줄에 같은 값이 남아, 사용자가 알려 준 번호로 로그를 찾을 수 있다.
 *
 * <p>번호는 서버가 만든다 — 들어온 머리의 값은 믿지 않는다. 보안 필터보다 먼저 돌아 로그인 실패 응답에도 번호가 붙는다. 계정 · 조직 · 주체 종류는 세션 · 접근
 * 토큰을 확인한 자리가 {@link LogFields#bindPrincipal}로 더하고, 요청이 끝나면 여기서 모두 지운다.
 */
@Component("mlaaRequestContextFilter") // 프레임워크에 같은 이름의 필터 빈(requestContextFilter)이 있어 이름을 따로 준다
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestContextFilter extends OncePerRequestFilter {

  /** 응답 머리 이름 */
  public static final String HEADER = "X-Request-Id";

  /** 로그 칸 이름 */
  public static final String LOG_KEY = LogFields.REQUEST_ID;

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String id = UUID.randomUUID().toString();
    response.setHeader(HEADER, id);
    LogFields.open(id);
    try {
      chain.doFilter(request, response);
    } finally {
      LogFields.close();
    }
  }
}
