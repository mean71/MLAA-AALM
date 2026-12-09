package dev.mlaa.global.common;

import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 이 요청을 보낸 계정과 주체 — 인증 어댑터가 만든다. 요청 인자로 만들거나 바꾸지 않는다.
 *
 * @param accountId 책임 계정
 * @param organizationId 조직
 * @param linkId 계정 연결(계정 ↔ 구성원). 프로젝트 연결 ID와 다른 값이다
 * @param memberId 구성원
 * @param sessionId 로그인 세션 — 사람 세션일 때만
 * @param kind 계정 종류
 * @param principalKind 주체 종류 — 사람 세션 또는 프로젝트 연결
 * @param connectionId 프로젝트 연결 — 프로젝트 연결 주체일 때만
 */
public record CurrentAccount(
    UUID accountId,
    UUID organizationId,
    UUID linkId,
    UUID memberId,
    @Nullable UUID sessionId,
    String kind,
    PrincipalKind principalKind,
    @Nullable UUID connectionId) {

  public CurrentAccount {
    Objects.requireNonNull(principalKind, "주체 종류");
    boolean human = principalKind == PrincipalKind.HUMAN_SESSION;
    if (human != (sessionId != null) || human == (connectionId != null)) {
      throw new IllegalArgumentException("사람 세션은 세션만, 프로젝트 연결은 연결 ID만 가진다");
    }
  }

  /** 유효한 로그인 세션에서 읽은 사람 */
  public static CurrentAccount humanSession(
      UUID accountId,
      UUID organizationId,
      UUID linkId,
      UUID memberId,
      UUID sessionId,
      String kind) {
    return new CurrentAccount(
        accountId,
        organizationId,
        linkId,
        memberId,
        sessionId,
        kind,
        PrincipalKind.HUMAN_SESSION,
        null);
  }

  /** 유효한 프로젝트 연결에서 읽은 에이전트 — 책임 계정과 그 구성원으로 일한다 */
  public static CurrentAccount projectConnection(
      UUID accountId,
      UUID organizationId,
      UUID linkId,
      UUID memberId,
      UUID connectionId,
      String kind) {
    return new CurrentAccount(
        accountId,
        organizationId,
        linkId,
        memberId,
        null,
        kind,
        PrincipalKind.PROJECT_CONNECTION,
        connectionId);
  }

  /** 사람이 로그인 세션으로 직접 보낸 요청인가 */
  public boolean human() {
    return principalKind == PrincipalKind.HUMAN_SESSION;
  }
}
