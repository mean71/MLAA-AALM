package dev.mlaa.foundation.records.spi;

import java.util.UUID;

/**
 * 승인본 뒤따름 — 기록의 판이 승인본이 되면 그 기록을 옛 버전으로 가리키던 쪽에 재확인 대상이 생긴다.
 *
 * <p>판이 승인본이 될 때만 같은 트랜잭션에서 부른다 — 지금은 기록의 직접 승인(결재 요청에서 연 승인 포함). 변경 요청 반영은 이 길을 지나지 않고 영향 미리보기의 계획
 * 줄로 연다. 초안을 고쳐 생긴 판은 부르지 않는다. 계산 · 생성은 영향 미리보기 포트와 같은 질의다.
 */
public interface VersionFollowers {

  /** 그 기록의 그 판이 승인본이 됐다 */
  void created(UUID organizationId, UUID recordId, int version);
}
