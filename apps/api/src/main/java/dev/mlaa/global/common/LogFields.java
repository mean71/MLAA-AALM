package dev.mlaa.global.common;

import java.util.UUID;
import org.slf4j.MDC;

/**
 * 로그 칸 이름의 정본 — 필터 · 처리기는 칸 이름을 글자로 쓰지 않고 여기 이름을 쓴다. 새 칸은 여기에만 더한다.
 *
 * <p>칸에는 식별자(UUID) · 종류 · 수만 싣는다. 연락처 · 표시 이름 · 본문 · 머리 값 · 질의 값 · 토큰은 싣지 않는다.
 */
public final class LogFields {

  /** 요청 번호 — 응답 머리와 같은 값 */
  public static final String REQUEST_ID = "request_id";

  /** 요청을 보낸 계정 */
  public static final String ACCOUNT_ID = "account_id";

  /** 그 계정의 조직 */
  public static final String ORGANIZATION_ID = "organization_id";

  /** 주체 종류 — {@link #ACTOR_HUMAN} · {@link #ACTOR_AGENT} · {@link #ACTOR_NONE} */
  public static final String ACTOR_KIND = "actor_kind";

  /** 요청 한 줄 로그 — 메서드 */
  public static final String HTTP_METHOD = "http.method";

  /** 요청 한 줄 로그 — 값이 들어가지 않은 경로 틀 */
  public static final String HTTP_ROUTE = "http.route";

  /** 요청 한 줄 로그 — 응답 상태 */
  public static final String HTTP_STATUS = "http.status";

  /** 요청 한 줄 로그 — 걸린 시간(밀리초) */
  public static final String DURATION_MS = "duration_ms";

  /**
   * 예외 클래스 이름. 「error」로 시작하는 이름은 쓰지 않는다 — 로그 형식(ECS)이 예외를 「error」 칸 묶음으로 적어 이름이 겹치면 그 줄이 통째로 빠진다
   */
  public static final String ERROR_CLASS = "exception_class";

  /** DB가 알린 SQL 상태 값 */
  public static final String SQL_STATE = "sql_state";

  /** 로그인 세션으로 들어온 사람 */
  public static final String ACTOR_HUMAN = "human";

  /** 프로젝트 연결로 들어온 에이전트 */
  public static final String ACTOR_AGENT = "agent";

  /** 아직 누구인지 확인하지 못한 요청 */
  public static final String ACTOR_NONE = "none";

  /** 요청 없이 서버가 스스로 돈 일(주기 일 · 뒤처리 일꾼) */
  public static final String ACTOR_SERVER = "server";

  /** 에이전트 호출의 연결 ID — 프로젝트 연결 주체일 때만. 에이전트 접근 기록 표의 연결 칸과 같은 값이라 요청 한 줄과 접근 기록을 잇는다 */
  public static final String CONNECTION_ID = "connection_id";

  private LogFields() {}

  /** 요청을 시작할 때 — 요청 번호를 넣고 주체는 「없음」으로 둔다 */
  public static void open(String requestId) {
    MDC.put(REQUEST_ID, requestId);
    MDC.put(ACTOR_KIND, ACTOR_NONE);
  }

  /** 세션 · 접근 토큰을 확인한 뒤 — 이 요청의 계정 · 조직 · 주체 종류를 로그 칸에 넣는다 */
  public static void bindPrincipal(CurrentAccount account) {
    MDC.put(ACCOUNT_ID, account.accountId().toString());
    MDC.put(ORGANIZATION_ID, account.organizationId().toString());
    MDC.put(ACTOR_KIND, account.human() ? ACTOR_HUMAN : ACTOR_AGENT);
    UUID connectionId = account.connectionId();
    if (connectionId != null) {
      MDC.put(CONNECTION_ID, connectionId.toString());
    }
  }

  /** 요청 없이 도는 일을 한 번 시작할 때 — 새 요청 번호를 넣고 주체는 「서버」로 둔다. 끝나면 {@link #close()} */
  public static void openBackground() {
    MDC.put(REQUEST_ID, UUID.randomUUID().toString());
    MDC.put(ACTOR_KIND, ACTOR_SERVER);
  }

  /** 요청이 끝날 때 — 이 요청이 넣은 칸을 모두 지운다(같은 스레드의 다음 요청에 새지 않게) */
  public static void close() {
    MDC.remove(REQUEST_ID);
    MDC.remove(ACCOUNT_ID);
    MDC.remove(ORGANIZATION_ID);
    MDC.remove(ACTOR_KIND);
    MDC.remove(CONNECTION_ID);
  }
}
