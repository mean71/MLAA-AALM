package dev.mlaa.foundation.auth.service;

/**
 * 토큰 끝점의 거절 — 값은 OAuth의 오류 낱말(invalid_grant · invalid_target · invalid_scope). 거절과 함께 한 철회는 남는다.
 */
public final class AgentOAuthFailure extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final String error;

  AgentOAuthFailure(String error) {
    super(error, null, false, false);
    this.error = error;
  }

  public String error() {
    return error;
  }
}
