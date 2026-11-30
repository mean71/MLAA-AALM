package dev.mlaa.foundation.records.spi;

import java.util.UUID;

/**
 * 새 버전 뒤따름 — 기록이 새 버전이 되면 그 기록을 옛 버전으로 가리키던 쪽에 재확인 대상이 생긴다.
 *
 * <p>기록 엔진이 둘째 버전부터 버전을 넣을 때마다 같은 트랜잭션에서 부른다(고치기 · 변경 요청 반영 모두).
 */
public interface VersionFollowers {

  /** 그 기록의 새 버전이 들어왔다 */
  void created(UUID organizationId, UUID recordId, int version);
}
