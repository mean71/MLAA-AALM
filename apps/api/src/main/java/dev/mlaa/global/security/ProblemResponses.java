package dev.mlaa.global.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * 필터가 바로 끊는 요청도 다른 실패와 같은 문제 응답으로 낸다 — 오류 응답 쪽(처리기)에 예외를 넘겨 본문을 쓰게 한다. 처리기가 받지 못하면(받는 형식이 맞지 않는 등)
 * 상태만 적는다.
 */
final class ProblemResponses {

  private ProblemResponses() {}

  static void send(
      HandlerExceptionResolver problems,
      HttpServletRequest request,
      HttpServletResponse response,
      Exception failure,
      int fallbackStatus) {
    if (problems.resolveException(request, response, null, failure) == null
        && !response.isCommitted()) {
      response.setStatus(fallbackStatus);
    }
  }
}
