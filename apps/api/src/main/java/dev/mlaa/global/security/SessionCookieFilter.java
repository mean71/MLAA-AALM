package dev.mlaa.global.security;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.LogFields;
import dev.mlaa.global.common.RedactedFailure;
import dev.mlaa.global.port.SessionPort;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 세션 쿠키가 있으면 그 계정으로 이 요청을 인증하고, 계정 · 조직 · 주체 종류를 이 요청의 로그 칸에 넣는다. 쿠키가 없거나 세션이 끝났으면 아무것도 하지 않는다(로그인
 * 필요로 떨어진다).
 */
final class SessionCookieFilter extends OncePerRequestFilter {

  private static final Logger log = LoggerFactory.getLogger(SessionCookieFilter.class);

  private final SessionPort sessions;
  private final String cookieName;

  SessionCookieFilter(SessionPort sessions, String cookieName) {
    this.sessions = sessions;
    this.cookieName = cookieName;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String token = cookie(request);
    if (token != null) {
      Optional<CurrentAccount> account = Optional.empty();
      try {
        account = sessions.resolve(token);
      } catch (RuntimeException e) {
        log.warn("세션을 확인하지 못했다 — 로그인하지 않은 요청으로 다룬다", RedactedFailure.of(e));
      }
      if (account.isPresent()) {
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
            UsernamePasswordAuthenticationToken.authenticated(account.get(), null, List.of()));
        SecurityContextHolder.setContext(context);
        LogFields.bindPrincipal(account.get());
      }
    }
    chain.doFilter(request, response);
  }

  private @org.jspecify.annotations.Nullable String cookie(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    for (Cookie cookie : cookies) {
      if (cookie.getName().equals(cookieName) && !cookie.getValue().isBlank()) {
        return cookie.getValue();
      }
    }
    return null;
  }
}
