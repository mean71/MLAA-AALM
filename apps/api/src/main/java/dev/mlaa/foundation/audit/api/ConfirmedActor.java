package dev.mlaa.foundation.audit.api;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.PrincipalKind;
import java.util.UUID;

/**
 * 거부 감사의 주체 — 이 요청보다 먼저 커밋된 조직 · 계정만 담는다.
 *
 * <p>거부 감사는 본 처리와 따로 된 트랜잭션에 쓴다. 그 트랜잭션의 외래 키 검사가 본 처리가 아직 커밋하지 않은 줄을 기다리면 서로 기다리게 되므로, 만들 수 있는 길을
 * 둘로 막는다 — 인증된 요청의 주체(세션 · 연결이 이미 커밋된 계정을 가리킨다)와, 로그인 전에 저장소에서 읽은 계정.
 */
public final class ConfirmedActor {

  private final AuditActor actor;

  private ConfirmedActor(AuditActor actor) {
    this.actor = actor;
  }

  /** 인증된 요청의 주체 */
  public static ConfirmedActor of(CurrentAccount current) {
    return new ConfirmedActor(AuditActor.of(current));
  }

  /** 로그인 전에 저장소에서 읽은(이 요청 전에 커밋된) 사람 계정 */
  public static ConfirmedActor storedAccount(UUID organizationId, UUID accountId) {
    return new ConfirmedActor(
        new AuditActor(organizationId, accountId, PrincipalKind.HUMAN_SESSION, null));
  }

  public AuditActor actor() {
    return actor;
  }
}
