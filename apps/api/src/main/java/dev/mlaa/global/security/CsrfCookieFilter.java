package dev.mlaa.global.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 위조 방지 쿠키를 응답마다 챙긴다.
 *
 * <p>프레임워크는 값을 누가 읽을 때에야 쿠키를 내려 준다. 화면은 값을 쿠키에서 읽으므로, 요청마다 여기서 한 번 읽어 쿠키가 없으면 내려 가게 한다.
 */
final class CsrfCookieFilter extends OncePerRequestFilter {

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    Object token = request.getAttribute(CsrfToken.class.getName());
    if (token instanceof CsrfToken csrf) {
      csrf.getToken();
    }
    chain.doFilter(request, response);
  }
}
