package dev.mlaa.global.error;

import org.jspecify.annotations.Nullable;

/** 글을 가린 예외 사슬 — 예외 종류와 스택 자리는 그대로 두고 글(입력 값 · SQL 문이 실릴 수 있음)만 뺀다. 로그에 스택을 남길 때만 쓴다. */
final class RedactedFailure extends RuntimeException {

  private static final long serialVersionUID = 1L;

  /** 사슬이 돌아도 끝나도록 둔 깊이 */
  private static final int MAX_DEPTH = 16;

  private RedactedFailure(String type, StackTraceElement[] frames, @Nullable Throwable cause) {
    super(type + " (글 가림)", cause, false, true);
    setStackTrace(frames);
  }

  static RedactedFailure of(Throwable failure) {
    return copy(failure, 0);
  }

  private static RedactedFailure copy(Throwable failure, int depth) {
    Throwable cause = failure.getCause();
    RedactedFailure next = cause == null || depth + 1 >= MAX_DEPTH ? null : copy(cause, depth + 1);
    return new RedactedFailure(failure.getClass().getName(), failure.getStackTrace(), next);
  }
}
