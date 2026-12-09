package dev.mlaa.foundation.records.api;

import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchRequest;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchResult;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 여러 기록을 한 번에 쓰는 자리 — 화면의 일괄 쓰기와 같은 연산이다. */
public interface RecordBatchWrites {

  /** 일괄 쓰기 — 전부 되거나 하나도 되지 않는다 */
  BatchResult write(
      CurrentAccount current,
      UUID projectId,
      BatchRequest request,
      RequestLedgerPort.@Nullable Key requestKey);
}
