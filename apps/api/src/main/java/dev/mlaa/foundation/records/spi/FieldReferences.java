package dev.mlaa.foundation.records.spi;

import java.util.List;
import java.util.UUID;

/**
 * 칸 참조 — 기록의 칸이 다른 기록을 가리키면 그것도 추적 링크 한 줄이다.
 *
 * <p>기록 엔진이 버전을 넣을 때마다 그 버전의 칸 참조 전부를 넘긴다. 받는 쪽은 같은 트랜잭션에서, 같은 대상이면 연결을 그대로 두고 대상이 바뀌거나 칸이 비었으면 옛
 * 연결을 끊고 새 연결을 만든다.
 */
public interface FieldReferences {

  /**
   * 칸 참조 하나.
   *
   * @param field 가리키는 칸의 키
   * @param toId 가리키는 기록
   * @param linkKind 추적 링크의 종류
   */
  record Reference(String field, UUID toId, String linkKind) {}

  /** 그 기록의 새 버전이 가리키는 것 전부로 연결을 맞춘다 */
  void sync(UUID organizationId, UUID recordId, int version, List<Reference> references);
}
