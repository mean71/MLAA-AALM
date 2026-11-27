package dev.mlaa.global.common;

import dev.mlaa.global.config.SessionProperties;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/** 세션 쿠키를 만드는 곳 하나 — 이름과 속성은 환경 설정이 정한다(스크립트가 읽지 못하고, 같은 사이트 요청에만 실린다). */
@Component
public class SessionCookies {

  private final SessionProperties properties;

  SessionCookies(SessionProperties properties) {
    this.properties = properties;
  }

  /** 세션 값을 실은 쿠키(Set-Cookie 머리의 값) */
  public String issue(String token, long maxAgeSeconds) {
    return cookie(token, maxAgeSeconds);
  }

  /** 쿠키를 지운다 */
  public String clear() {
    return cookie("", 0);
  }

  private String cookie(String value, long maxAgeSeconds) {
    return ResponseCookie.from(properties.cookieName(), value)
        .httpOnly(true)
        .secure(properties.cookieSecure())
        .sameSite("Lax")
        .path("/")
        .maxAge(maxAgeSeconds)
        .build()
        .toString();
  }
}
