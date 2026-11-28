package dev.mlaa.global.port;

import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 권한 판정의 자리 — 「이 계정이 이 범위에서 이 행위를 할 수 있나」. 권한 모듈이 채운다.
 *
 * <p>쓰기와 조회의 첫 줄에서 부른다. 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다. 원천은 내 유효 권한과 같다(끊지 않은 역할 할당 → 역할 버전의 허용 행위).
 */
public interface AuthorizationPort {

  /** 할 수 없으면 403(권한 없음)으로 실패하고 감사에 거부 한 줄을 남긴다. projectId가 없으면 조직 범위 */
  void require(CurrentAccount current, String actionId, @Nullable UUID projectId);

  /** 대상이 알려진 호출은 거부 감사에도 그 ID를 남긴다. */
  default void require(
      CurrentAccount current, String actionId, @Nullable UUID projectId, @Nullable UUID targetId) {
    require(current, actionId, projectId);
  }

  /** 판정만 한다(감사에 남기지 않는다) */
  boolean allowed(CurrentAccount current, String actionId, @Nullable UUID projectId);

  /** 다른 계정이 지금도 그 행위를 할 수 있는지 확인한다. 거부 감사의 주체는 실행을 요청한 계정이다. */
  void requireForAccount(
      CurrentAccount current,
      UUID accountId,
      String actionId,
      UUID projectId,
      String attemptedAction);

  /** 역할 할당의 근거와 판정에 쓴 그 역할의 지금 버전 */
  record GrantBasis(UUID id, int version) {}

  /** 새 역할 전체를 혼자 덮는 근거. 없으면 null. projectId 없는 프로젝트 범위는 목록 미리 보기다. */
  @Nullable GrantBasis delegationBasis(
      CurrentAccount current, UUID roleId, String scopeKind, @Nullable UUID projectId);
}
