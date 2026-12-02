package dev.mlaa.global.error;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * 모든 실패를 같은 모양(RFC 9457 문제 응답, application/problem+json)으로 낸다.
 *
 * <p>계약에 오류 코드가 있는 실패는 그 type 주소로, 계약에 없는 틀 수준의 실패(없는 경로·허용하지 않는 메서드·서버 오류 등)는 표준 기본값(type 없음 =
 * about:blank, 제목 = 상태 문구)으로 낸다. 서버 오류의 내부 사정은 응답에 싣지 않고 로그에만 남긴다.
 */
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  @ExceptionHandler(MlaaException.class)
  ResponseEntity<ProblemDetail> onProblem(MlaaException ex) {
    ProblemDetail body = ProblemWriter.body(ex.errorCode(), ex.detail());
    if (!ex.errors().isEmpty()) {
      body.setProperty("errors", ex.errors());
    }
    return ResponseEntity.status(ex.errorCode().status()).body(body);
  }

  @ExceptionHandler(AuthenticationException.class)
  ResponseEntity<ProblemDetail> onUnauthenticated(AuthenticationException ex) {
    return respond(ErrorCode.UNAUTHENTICATED, null);
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<ProblemDetail> onDenied(AccessDeniedException ex) {
    return respond(ErrorCode.ACTION_NOT_PERMITTED, null);
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ProblemDetail> onUnexpected(Exception ex) {
    log.error("처리하지 못한 오류", ex);
    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
        .body(ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR));
  }

  @Override
  protected @Nullable ResponseEntity<Object> handleHttpMessageNotReadable(
      HttpMessageNotReadableException ex,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    ErrorCode code = ErrorCode.MALFORMED_REQUEST;
    return handleExceptionInternal(
        ex, ProblemWriter.body(code, null), headers, code.status(), request);
  }

  @Override
  protected @Nullable ResponseEntity<Object> handleMethodArgumentNotValid(
      MethodArgumentNotValidException ex,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    ErrorCode code = ErrorCode.SCHEMA_VIOLATION;
    ProblemDetail body = ProblemWriter.body(code, null);
    body.setProperty(
        "errors",
        ex.getBindingResult().getFieldErrors().stream()
            .map(error ->
                new MlaaException.FieldIssue(
                    InputFieldPaths.pointer(ex.getParameter().getParameterType(), error.getField()),
                    code.code(),
                    error.getDefaultMessage() == null ? code.title() : error.getDefaultMessage()))
            .toList());
    return handleExceptionInternal(ex, body, headers, code.status(), request);
  }

  private static ResponseEntity<ProblemDetail> respond(ErrorCode code, @Nullable String detail) {
    return ResponseEntity.status(code.status()).body(ProblemWriter.body(code, detail));
  }
}
