package dev.mlaa.global.common;

import java.util.List;
import org.jspecify.annotations.Nullable;

/** 모듈이 실패를 알리는 예외. 오류 코드만 정하면 오류 응답 모양은 한곳(global.error)에서 만든다. */
public class MlaaException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final ErrorCode errorCode;
  private final @Nullable String detail;
  private boolean audited;
  private List<FieldIssue> errors = List.of();
  private @Nullable Long retryAfterSeconds;

  /** 원천 JSON 입력 칸을 가리키는 오류. */
  public record FieldIssue(String field, String code, String message) {}

  public static MlaaException field(ErrorCode code, String field, String message) {
    MlaaException exception = new MlaaException(code, message);
    exception.errors = List.of(new FieldIssue(field, code.code(), message));
    return exception;
  }

  /** 칸 여럿을 함께 가리키는 오류 — 한 번에 고칠 곳을 모두 알린다 */
  public static MlaaException fields(ErrorCode code, String message, List<String> fields) {
    MlaaException exception = new MlaaException(code, message);
    exception.errors =
        fields.stream().map(field -> new FieldIssue(field, code.code(), message)).toList();
    return exception;
  }

  public List<FieldIssue> errors() {
    return errors;
  }

  /** 같은 거부를 바깥 쓰기 경계가 중복 기록하지 않도록 표시한다. */
  public MlaaException audited() {
    audited = true;
    return this;
  }

  public boolean isAudited() {
    return audited;
  }

  /** 한도에 걸린 거부에 다시 할 수 있는 때(초)를 싣는다 — 응답의 Retry-After 머리로 나간다. 1초보다 작으면 1초 */
  public MlaaException retryAfter(long seconds) {
    retryAfterSeconds = Math.max(1, seconds);
    return this;
  }

  public @Nullable Long waitSeconds() {
    return retryAfterSeconds;
  }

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
