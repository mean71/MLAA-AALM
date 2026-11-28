package dev.mlaa.foundation.records.api;

import java.util.UUID;

/** 기록별 버전 확인·값 검증·저장. 쓰기 틀이 정한 차례로 같은 트랜잭션에서 호출한다. */
public interface WriteStep<T> {
  void validate();

  void checkVersion();

  T apply();

  UUID targetId(T result);
}
