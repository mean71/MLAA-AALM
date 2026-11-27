package dev.mlaa.global.common;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 권한 판정의 자리 — 「이 계정이 이 범위에서 이 행위를 할 수 있나」. 권한 모듈이 채운다.
 *
 * <p>쓰기와 조회의 첫 줄에서 부른다. 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다. 원천은 내 유효 권한과 같다(끊지 않은 역할 할당 → 역할 버전의 허용 행위).
 */
public interface PermissionPort {

  /** 할 수 없으면 403(권한 없음)으로 실패하고 감사에 거부 한 줄을 남긴다. projectId가 없으면 조직 범위 */
  void require(CurrentAccount current, String actionId, @Nullable UUID projectId);

  /** 판정만 한다(감사에 남기지 않는다) */
  boolean allowed(CurrentAccount current, String actionId, @Nullable UUID projectId);
}
