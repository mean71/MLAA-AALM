package dev.mlaa.global.web;

import dev.mlaa.global.common.LogFields;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/**
 * 요청 한 줄 로그 — 요청이 끝나면 메서드 · 경로 틀 · 상태 · 걸린 시간을 INFO 한 줄로 남긴다. 요청 번호 · 계정 · 조직 · 주체 종류는 같은 줄의 로그 칸에
 * 실린다(요청 맥락 필터 바로 안쪽에서 돈다).
 *
 * <p>경로는 처리기가 맞춘 틀(예: {@code /api/v1/projects/{projectId}})로 적는다. 처리기에 닿기 전에 끝난 요청(로그인 필요 · 필터 거부 ·
 * 없는 경로)은 실제 경로에서 숫자 · 기호가 든 토막을 {@code {값}}으로 바꿔 적는다. 본문 · 질의 값 · 머리 값은 적지 않는다. 상태 점검 경로는 남기지 않는다.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class AccessLogFilter extends OncePerRequestFilter {

  private static final Logger log = LoggerFactory.getLogger(AccessLogFilter.class);

  /** 남기지 않는 경로(상태 점검) */
  private static final String HEALTH = "/actuator/health";

  /** 값으로 보지 않는 토막 — 영문 소문자 낱말(앞의 점 · 끝의 숫자 하나는 됨 — .well-known · v1 · oauth2) */
  private static final Pattern WORD = Pattern.compile("\\.?[a-z][a-z._-]{0,38}[0-9]?");

  /** 경로 틀에 남기는 토막 수의 상한 */
  private static final int MAX_SEGMENTS = 12;

  static final String VALUE = "{값}";

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    String path = path(request);
    return path.equals(HEALTH) || path.startsWith(HEALTH + "/");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    long started = System.nanoTime();
    boolean failed = true;
    try {
      chain.doFilter(request, response);
      failed = false;
    } finally {
      long millis = (System.nanoTime() - started) / 1_000_000;
      // 처리되지 않은 예외가 밖으로 나가면 컨테이너가 500으로 끝낸다
      int status = failed ? HttpServletResponse.SC_INTERNAL_SERVER_ERROR : response.getStatus();
      log.atInfo()
          .addKeyValue(LogFields.HTTP_METHOD, request.getMethod())
          .addKeyValue(LogFields.HTTP_ROUTE, route(request))
          .addKeyValue(LogFields.HTTP_STATUS, status)
          .addKeyValue(LogFields.DURATION_MS, millis)
          .log("요청 끝");
    }
  }

  /** 처리기가 맞춘 경로 틀, 없으면 값 토막을 가린 경로 */
  static String route(HttpServletRequest request) {
    Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
    if (pattern instanceof String matched && !matched.isEmpty()) {
      return matched;
    }
    return masked(path(request));
  }

  /** 값처럼 보이는 토막(숫자가 든 것 · 기호 · 대문자 · 퍼센트 인코딩 · 긴 글)을 가린다 */
  static String masked(String path) {
    String[] parts = path.split("/", -1);
    StringBuilder out = new StringBuilder();
    int kept = 0;
    for (int i = 1; i < parts.length; i++) {
      if (kept == MAX_SEGMENTS) {
        out.append("/…");
        break;
      }
      String part = parts[i];
      out.append('/').append(part.isEmpty() || WORD.matcher(part).matches() ? part : VALUE);
      kept++;
    }
    return out.isEmpty() ? "/" : out.toString();
  }

  private static String path(HttpServletRequest request) {
    return request.getRequestURI().substring(request.getContextPath().length());
  }
}
