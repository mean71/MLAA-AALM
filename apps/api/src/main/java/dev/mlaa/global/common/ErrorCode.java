package dev.mlaa.global.common;

import java.net.URI;
import org.springframework.http.HttpStatus;

/**
 * 오류 코드 — API 계약의 이유 코드 가운데 어느 모듈에나 나오는 공통 코드. 모듈이 실패를 알릴 때 이 값으로 {@link MlaaException}을 던진다.
 *
 * <p>코드·상태·type 주소는 API 계약의 오류 코드 표와 같아야 한다. 업무 코드(모듈마다의 이유 코드)는 그 모듈을 만들 때 계약에서 옮겨 더한다.
 */
public enum ErrorCode {
  MALFORMED_REQUEST("malformed_request", HttpStatus.BAD_REQUEST, "요청을 읽을 수 없습니다"),
  UNAUTHENTICATED("unauthenticated", HttpStatus.UNAUTHORIZED, "로그인이 필요합니다"),
  ACTION_NOT_PERMITTED("action_not_permitted", HttpStatus.FORBIDDEN, "이 일을 할 권한이 없습니다"),
  NOT_VISIBLE("not_visible", HttpStatus.NOT_FOUND, "찾을 수 없습니다"),
  SCHEMA_VIOLATION("schema_violation", HttpStatus.UNPROCESSABLE_CONTENT, "입력 값이 형식에 맞지 않습니다"),
  VERSION_CONFLICT("version_conflict", HttpStatus.CONFLICT, "그 사이 다른 저장이 있었습니다 — 다시 읽어 주세요"),
  ID_UNAVAILABLE("id_unavailable", HttpStatus.CONFLICT, "이 ID는 쓸 수 없습니다"),
  REQUEST_IN_PROGRESS("request_in_progress", HttpStatus.CONFLICT, "같은 요청을 처리하는 중입니다"),
  VALUE_CHECK_FAILED("value_check_failed", HttpStatus.UNPROCESSABLE_CONTENT, "입력 값이 조건에 맞지 않습니다"),
  RATE_LIMITED("rate_limited", HttpStatus.TOO_MANY_REQUESTS, "요청이 너무 잦습니다"),
  TEMPORARILY_UNAVAILABLE(
      "temporarily_unavailable", HttpStatus.SERVICE_UNAVAILABLE, "잠시 뒤에 다시 해 주세요");

  private static final String BASE = "https://mlaa.dev/problems/";

  private final String code;
  private final HttpStatus status;
  private final String title;

  ErrorCode(String code, HttpStatus status, String title) {
    this.code = code;
    this.status = status;
    this.title = title;
  }

  /** 계약의 이유 코드 */
  public String code() {
    return code;
  }

  public HttpStatus status() {
    return status;
  }

  /** 사람이 읽는 짧은 제목(화면 문구는 화면이 코드로 고른다) */
  public String title() {
    return title;
  }

  /** 문제 응답의 type 주소 */
  public URI uri() {
    return URI.create(BASE + code);
  }
}
