package dev.mlaa.foundation.audit.api;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.MlaaException;
import java.util.UUID;
import java.util.function.Supplier;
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
   * <p>조직·주체는 이미 커밋된 식별자여야 한다. 바깥 트랜잭션은 감사의 외래 키 검사가 읽는 줄에 KEY SHARE와 충돌하는 잠금을 잡지 않아야 한다.
   *
   * @param reason 거부한 까닭(행위_권한_없음 · 범위_밖 등). 기존 허용 값에 맞는 까닭이 없으면 빈 값.
   */
  void denied(UUID organizationId, UUID accountId, String actionId, @Nullable String reason);

  /** 이미 커밋된 대상 ID도 함께 보존한다. 바깥 트랜잭션에서 새로 만드는 대상은 null로 넘긴다. */
  void denied(
      UUID organizationId,
      UUID accountId,
      String actionId,
      @Nullable UUID targetId,
      @Nullable String reason);

  /** 조직을 알아내지 못한 로그인 실패. 자격 원문은 저장하지 않는다. */
  void unknownLoginDenied();

  /** 가입 처리의 되돌림과 독립된 서비스 상한 사건. */
  void signupLimitReached();

  /** 알려진 주체의 쓰기·조회 거부를 처리 롤백과 별개로 한 번 남긴다. */
  static <T> T attempt(
      AuditLog audit,
      CurrentAccount current,
      String action,
      @Nullable UUID target,
      Supplier<T> work) {
    try {
      return work.get();
    } catch (MlaaException e) {
      if (!e.isAudited()) {
        String reason =
            switch (e.errorCode()) {
              case ACTION_NOT_PERMITTED -> "행위_권한_없음";
              case NOT_VISIBLE -> "볼_권한_없음";
              case VERSION_CONFLICT -> "버전 불일치";
              default -> null;
            };
        audit.denied(current.organizationId(), current.accountId(), action, target, reason);
        e.audited();
      }
      throw e;
    }
  }

  /** 허용된 일 한 건 */
  void allowed(
      UUID organizationId, @Nullable UUID accountId, String actionId, @Nullable UUID targetId);
}
