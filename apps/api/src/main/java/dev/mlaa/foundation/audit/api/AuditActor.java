package dev.mlaa.foundation.audit.api;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.PrincipalKind;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 감사의 주체 — 책임 계정 · 주체 종류 · 연결. 출처는 주체 종류에서 정해진다(요청 입력으로 바꾸지 않는다).
 *
 * @param organizationId 조직
 * @param accountId 책임 계정
 * @param principalKind 주체 종류
 * @param connectionId 프로젝트 연결 — 사람 세션이면 없음
 */
public record AuditActor(
    UUID organizationId,
    @Nullable UUID accountId,
    PrincipalKind principalKind,
    @Nullable UUID connectionId) {

  public AuditActor {
    Objects.requireNonNull(organizationId, "조직");
    Objects.requireNonNull(principalKind, "주체 종류");
    if ((principalKind == PrincipalKind.PROJECT_CONNECTION) != (connectionId != null)) {
      throw new IllegalArgumentException("연결 ID는 프로젝트 연결 주체에만 있다");
    }
  }

  /** 인증된 요청의 주체 */
  public static AuditActor of(CurrentAccount current) {
    return new AuditActor(
        current.organizationId(),
        current.accountId(),
        current.principalKind(),
        current.connectionId());
  }

  /** 세션이 생기기 전의 사람(가입 · 로그인 · 패스키 등록) — 같은 트랜잭션의 허용 감사에만 쓴다 */
  public static AuditActor beforeSession(UUID organizationId, UUID accountId) {
    return new AuditActor(organizationId, accountId, PrincipalKind.HUMAN_SESSION, null);
  }

  /** 감사 출처 */
  public String origin() {
    return principalKind.origin();
  }
}
