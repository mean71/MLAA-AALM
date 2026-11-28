package dev.mlaa.foundation.records.api;

/** 권한 → 버전 확인 → 값 검증 → 저장 → 감사를 한 트랜잭션으로 묶는 공개 쓰기 틀. */
public interface WriteTemplate {
  <T> T execute(WriteCommand command, WriteStep<T> step);
}
