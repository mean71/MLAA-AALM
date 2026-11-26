package dev.mlaa.global.common;

import org.jspecify.annotations.Nullable;

/** 모듈이 실패를 알리는 예외. 오류 코드만 정하면 오류 응답 모양은 한곳(global.error)에서 만든다. */
public class MlaaException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final ErrorCode errorCode;
  private final @Nullable String detail;

  public MlaaException(ErrorCode errorCode) {
    super(errorCode.code());
    this.errorCode = errorCode;
    this.detail = null;
  }

  /** detail은 응답에 그대로 나간다 — 내부 사정(식별자·SQL·경로)을 넣지 않는다. */
  public MlaaException(ErrorCode errorCode, String detail) {
    super(errorCode.code() + ": " + detail);
    this.errorCode = errorCode;
    this.detail = detail;
  }

  public ErrorCode errorCode() {
    return errorCode;
  }

  /** 응답에 실을 설명. 없으면 제목만 나간다. */
  public @Nullable String detail() {
    return detail;
  }
}
