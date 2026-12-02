package dev.mlaa.foundation.audit.api;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.UUID;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;

/**
 * 감사 기록을 남기는 자리. 주체 · 출처 · 연결은 인증된 주체에서만 온다.
 *
 * <ul>
 *   <li>허용: 본 처리와 같은 트랜잭션 — 본 처리가 되돌려지면 함께 되돌려지고, 감사가 실패하면 본 처리도 커밋되지 않는다.
 *   <li>거부(버전 불일치 포함): 바깥 트랜잭션이 끝난 뒤 따로 된 트랜잭션 — 본 처리가 되돌려져도 남는다. 주체는 이미 커밋된 식별자만 받는다({@link
 *       ConfirmedActor}).
 * </ul>
 */
public interface AuditLog {

  /** 허용된 일 한 건 — 부르는 쪽 트랜잭션(조직 맥락이 걸린)에 참여한다. */
  void allowed(AuditActor actor, AuditEntry entry);

  /**
   * 거부된 일 한 건. 바깥 트랜잭션이 있으면 그것이 끝난 뒤에, 없으면 바로 따로 된 트랜잭션에 쓴다.
   *
   * @param reason 기존 허용 값의 까닭. 맞는 값이 없으면 null. {@link DenyReason#VERSION_MISMATCH}이면 판정도 「버전 불일치」
   */
  void denied(ConfirmedActor actor, AuditEntry entry, @Nullable DenyReason reason);

  /** 조직을 알아내지 못한 로그인 실패. 자격 원문은 저장하지 않는다. */
  void unknownLoginDenied();

  /** 가입 처리의 되돌림과 독립된 서비스 상한 사건. */
  void signupLimitReached();

  /** 가입 인증번호 처리의 되돌림과 독립된 서비스 전체 하루 상한 사건. */
  void signupCodeLimitReached();

  /** 로그인 세션 밖에서 서버가 한 일의 허용 한 건 — 설치 명령만. 계정 칸은 비고 출처는 「서버 상태」다. 부르는 쪽 트랜잭션(조직 맥락이 걸린)에 참여한다. */
  void serverAllowed(UUID organizationId, AuditEntry entry);

  /**
   * 설치 명령의 조직 밖 사건 한 줄 — 서비스 관리자 칸 · 행위 칸은 비운다(서비스 관리자의 행위가 아니다). 부르는 쪽 트랜잭션에 참여한다.
   *
   * @param kind 사건 종류 — 설치 명령의 셋만
   * @param target 사건 대상(운영 조직 · 서비스 관리자 계정)
   * @param activationCodeId 사건이 낸 활성화 코드 — 없으면 null
   * @param basis 판단 근거(설치 명령 · 환경 · 판)
   */
  void installEvent(String kind, UUID target, @Nullable UUID activationCodeId, String basis);

  /** 인증된 주체의 허용 한 건 */
  default void allowed(CurrentAccount current, String actionId, @Nullable UUID targetId) {
    allowed(AuditActor.of(current), AuditEntry.of(actionId, targetId));
  }

  /** 인증된 주체의 거부 한 건. 대상은 이미 커밋된 것만 — 이 요청에서 새로 만드는 대상은 null */
  default void denied(
      CurrentAccount current,
      String actionId,
      @Nullable UUID targetId,
      @Nullable DenyReason reason) {
    denied(ConfirmedActor.of(current), AuditEntry.of(actionId, targetId), reason);
  }

  /** 오류 코드에 맞는 기존 까닭. 없으면 null */
  static @Nullable DenyReason reasonOf(ErrorCode code) {
    return switch (code) {
      case ACTION_NOT_PERMITTED -> DenyReason.ACTION_NOT_PERMITTED;
      case NOT_VISIBLE -> DenyReason.NOT_VISIBLE;
      case VERSION_CONFLICT -> DenyReason.VERSION_MISMATCH;
      default -> null;
    };
  }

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
        audit.denied(current, action, target, reasonOf(e.errorCode()));
        e.audited();
      }
      throw e;
    }
  }
}
