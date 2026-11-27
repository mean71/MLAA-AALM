package dev.mlaa.foundation.audit.api;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 감사 기록을 남기는 자리. 쓰기와 같은 트랜잭션에서 부른다 — 쓰기가 되돌려지면 기록도 함께 되돌려진다.
 *
 * <p>부르는 쪽이 조직 맥락을 이미 걸어 둔 상태여야 한다.
 */
public interface AuditLog {

  /** 허용된 일 한 건 */
  void allowed(
      UUID organizationId, @Nullable UUID accountId, String actionId, @Nullable UUID targetId);
}
