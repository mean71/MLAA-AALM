package dev.mlaa.foundation.records.spi;

import dev.mlaa.foundation.records.api.WriteCommand;
import org.jspecify.annotations.Nullable;

/**
 * 쓰기 틀의 요청 기록 자리 — 시작에서 같은 요청의 처음 결과를 찾고, 저장 뒤 같은 트랜잭션에서 결과 요지를 남긴다. 명령에 요청 열쇠가 없으면 아무것도 하지 않는다.
 */
public interface RequestLedger {

  /**
   * 같은 주체 · 요청 ID의 처음 결과. 처리 중이면 409 request_in_progress, 같은 열쇠에 내용이 다르면 422 value_check_failed.
   *
   * @return 처음 결과 요지에서 다시 만든 결과 — 처음 오는 요청이면 없음
   */
  <T> @Nullable T begin(WriteCommand command, Class<T> resultType);

  /** 처음 결과 요지를 남긴다 */
  void complete(WriteCommand command, Object result);
}
