package dev.mlaa.global.error;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.LogFields;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.RedactedFailure;
import java.sql.SQLException;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.PessimisticLockingFailureException;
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

  /** PostgreSQL 교착 · 잠금 얻기 실패 상태 코드 */
  private static final String DEADLOCK = "40P01";

  private static final String LOCK_NOT_AVAILABLE = "55P03";

  private static final String LOCK_CONFLICT_DETAIL = "다른 저장과 겹쳤습니다 — 잠시 뒤 다시 시도해 주세요";

  @ExceptionHandler(MlaaException.class)
  ResponseEntity<ProblemDetail> onProblem(MlaaException ex) {
    ProblemDetail body = ProblemWriter.body(ex.errorCode(), ex.detail());
    if (!ex.errors().isEmpty()) {
      body.setProperty("errors", ex.errors());
    }
    ResponseEntity.BodyBuilder reply = ResponseEntity.status(ex.errorCode().status());
    Long retryAfter = ex.waitSeconds();
    if (retryAfter != null) {
      reply.header(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
    }
    return reply.body(body);
  }

  @ExceptionHandler(AuthenticationException.class)
  ResponseEntity<ProblemDetail> onUnauthenticated(AuthenticationException ex) {
    return respond(ErrorCode.UNAUTHENTICATED, null);
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<ProblemDetail> onDenied(AccessDeniedException ex) {
    return respond(ErrorCode.ACTION_NOT_PERMITTED, null);
  }

  /**
   * DB가 교착을 끊었거나 잠금을 얻지 못한 쓰기 — 트랜잭션은 통째로 되돌려져 남은 것이 없다. 다른 저장과 겹친 것이므로 서버 오류가 아니라 409로 다시 시도하게 한다.
   */
  @ExceptionHandler(PessimisticLockingFailureException.class)
  ResponseEntity<ProblemDetail> onLockFailure(PessimisticLockingFailureException ex) {
    return lockConflict(ex);
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ProblemDetail> onUnexpected(Exception ex) {
    // 변환되지 않고 감싸여 온 교착(40P01) · 잠금 실패(55P03)도 같이 다룬다
    if (lockFailureState(ex)) {
      return lockConflict(ex);
    }
    // 예외의 글에는 입력 값이 실릴 수 있다(DB 오류의 키 값 · SQL 문, 그 밖 예외가 이어 붙인 값) — 예외 종류 · SQL 상태 값과 글을 가린 스택만 남긴다
    SQLException sql = sqlCause(ex);
    if (sql == null) {
      log.atError()
          .addKeyValue(LogFields.ERROR_CLASS, ex.getClass().getName())
          .setCause(RedactedFailure.of(ex))
          .log("처리하지 못한 오류");
    } else {
      log.atError()
          .addKeyValue(LogFields.ERROR_CLASS, ex.getClass().getName())
          .addKeyValue(LogFields.SQL_STATE, String.valueOf(sql.getSQLState()))
          .setCause(RedactedFailure.of(ex))
          .log("DB 오류로 처리하지 못함");
    }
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

  private static ResponseEntity<ProblemDetail> lockConflict(Exception ex) {
    log.warn("다른 저장과 겹쳐 DB가 이 쓰기를 되돌림 — 409로 답함: {}", ex.getClass().getName());
    return respond(ErrorCode.VERSION_CONFLICT, LOCK_CONFLICT_DETAIL);
  }

  /** 원인 사슬에서 처음 만나는 DB 오류 — 없으면 null */
  private static @Nullable SQLException sqlCause(Throwable ex) {
    Throwable at = ex;
    for (int depth = 0; at != null && depth < 16; depth++, at = at.getCause()) {
      if (at instanceof SQLException sql) {
        return sql;
      }
    }
    return null;
  }

  private static boolean lockFailureState(Throwable ex) {
    // 원인 사슬이 돌아도 끝나도록 깊이를 둔다
    Throwable at = ex;
    for (int depth = 0; at != null && depth < 16; depth++, at = at.getCause()) {
      if (at instanceof PessimisticLockingFailureException) {
        return true;
      }
      if (at instanceof SQLException sql
          && (DEADLOCK.equals(sql.getSQLState()) || LOCK_NOT_AVAILABLE.equals(sql.getSQLState()))) {
        return true;
      }
    }
    return false;
  }

  private static ResponseEntity<ProblemDetail> respond(ErrorCode code, @Nullable String detail) {
    return ResponseEntity.status(code.status()).body(ProblemWriter.body(code, detail));
  }
}
