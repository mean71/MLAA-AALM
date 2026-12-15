package dev.mlaa.global.common;

import java.time.Duration;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 이 트랜잭션이 볼 수 있는 줄의 범위를 DB에 건다.
 *
 * <p>조직에 속한 표는 조직 맥락을 건 트랜잭션에서만 보이고 써진다. 로그인 전에는 조직을 모르므로, 찾는 값(흐름 값 해시 · 세션 토큰 해시 · 자격 ID · 코드
 * 해시)에 묶인 인증 범위로 그 줄 하나만 읽는다. 트랜잭션 밖에서는 효과가 없어 거부한다.
 */
@Component
public class DbScope {

  private final JdbcTemplate jdbc;

  DbScope(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 조직 맥락 — 이 트랜잭션이 끝날 때까지 */
  public void organization(UUID organizationId) {
    set("app.org_id", organizationId.toString());
  }

  /** 인증 범위 — 이 키에 묶인 줄 하나만 읽힌다 */
  public void authLookup(byte[] key) {
    set("app.scope", "auth");
    set("app.auth_key", CodeHasher.hex(key));
  }

  /** 문 하나의 시간 상한 — 이 트랜잭션이 끝날 때까지. 넘는 문은 DB가 멈춘다 */
  public void statementTimeout(Duration limit) {
    if (limit.isZero() || limit.isNegative()) {
      throw new IllegalArgumentException("문 시간 상한은 0보다 커야 한다");
    }
    set("statement_timeout", limit.toMillis() + "ms");
  }

  private void set(String name, String value) {
    if (!TransactionSynchronizationManager.isActualTransactionActive()) {
      throw new IllegalStateException("DB 범위는 트랜잭션 안에서만 건다");
    }
    jdbc.queryForObject("select set_config(?, ?, true)", String.class, name, value);
  }
}
