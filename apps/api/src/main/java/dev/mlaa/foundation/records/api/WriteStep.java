package dev.mlaa.foundation.records.api;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 기록별 버전 확인·값 검증·저장. 쓰기 틀이 정한 차례로 같은 트랜잭션에서 호출한다. */
public interface WriteStep<T> {
  void validate();

  void checkVersion();

  T apply();

  UUID targetId(T result);

  /** 확인된 기준 판(잠근 뒤의 최신 판). 새로 만들면 없음. 거부 감사에도 남는다. */
  default @Nullable Integer baseVersion() {
    return null;
  }

  /** 저장으로 실제로 생긴 새 판 */
  default @Nullable Integer newVersion(T result) {
    return null;
  }
}
