package dev.mlaa.foundation.records.spi;

import java.util.UUID;

/**
 * 승인본 뒤따름 — 기록의 판이 승인본이 되면 그 기록을 옛 버전으로 가리키던 쪽에 재확인 대상이 생긴다.
 *
 * <p>판이 승인본이 될 때만 같은 트랜잭션에서 부른다 — 직접 승인, 변경 요청 반영으로 승인본이 된 판. 초안을 고쳐 생긴 판은 부르지 않는다.
 */
public interface VersionFollowers {

  /** 그 기록의 그 판이 승인본이 됐다 */
  void created(UUID organizationId, UUID recordId, int version);
}
