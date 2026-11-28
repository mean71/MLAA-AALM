package dev.mlaa.foundation.records.spi;

import dev.mlaa.foundation.records.api.WriteCommand;

/** 요청 원장의 시작·완료 자리. 저장 구현을 연결하기 전에는 한 번 처리 보장을 제공하지 않는다. */
public interface RequestLedger {
  void begin(WriteCommand command);

  void complete(WriteCommand command, Object result);
}
