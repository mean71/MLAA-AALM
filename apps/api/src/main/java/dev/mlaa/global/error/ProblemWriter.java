package dev.mlaa.global.error;

import dev.mlaa.global.common.ErrorCode;
import org.jspecify.annotations.Nullable;
import org.springframework.http.ProblemDetail;

/** 오류 코드를 문제 응답 본문(RFC 9457)으로 옮긴다. 응답 본문의 모양은 여기 한곳에서만 정한다. */
final class ProblemWriter {

  private ProblemWriter() {}

  static ProblemDetail body(ErrorCode code, @Nullable String detail) {
    ProblemDetail problem = ProblemDetail.forStatus(code.status());
    problem.setType(code.uri());
    problem.setTitle(code.title());
    if (detail != null) {
      problem.setDetail(detail);
    }
    return problem;
  }
}
