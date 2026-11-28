package dev.mlaa.foundation.audit.api;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 감사 기록을 남기는 자리. 쓰기와 같은 트랜잭션에서 부른다 — 쓰기가 되돌려지면 기록도 함께 되돌려진다.
 *
 * <p>부르는 쪽이 조직 맥락을 이미 걸어 둔 상태여야 한다.
 */
public interface AuditLog {

  /**
   * 거부된 일 한 건 — 본 처리가 되돌려져도 남도록 따로 된 트랜잭션에 넣는다(조직 맥락도 여기서 건다).
   *
   * @param reason 거부한 까닭(행위_권한_없음 · 범위_밖 등). 기존 허용 값에 맞는 까닭이 없으면 빈 값.
   */
  void denied(UUID organizationId, UUID accountId, String actionId, @Nullable String reason);

  /** 허용된 일 한 건 */
  void allowed(
      UUID organizationId, @Nullable UUID accountId, String actionId, @Nullable UUID targetId);
}
