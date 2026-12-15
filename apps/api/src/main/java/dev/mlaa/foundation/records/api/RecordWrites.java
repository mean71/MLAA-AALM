package dev.mlaa.foundation.records.api;

import dev.mlaa.foundation.records.dto.RecordDtos.Moved;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 기록을 쓰는 자리 — 화면의 쓰기와 같은 연산이다. 권한 판정 · 감사 · 요청 장부는 구현이 한다. */
public interface RecordWrites {

  /** 새 기록 */
  Saved create(
      CurrentAccount current,
      UUID projectId,
      RecordCreate request,
      RequestLedgerPort.@Nullable Key requestKey);

  /** 기준 버전 위에 새 버전 */
  Saved update(
      CurrentAccount current,
      UUID recordId,
      RecordUpdate request,
      RequestLedgerPort.@Nullable Key requestKey);

  /** 지우기 — 휴지통으로 옮기거나, 승인된 적 있는 기록이면 폐기한다 */
  Moved delete(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      RequestLedgerPort.@Nullable Key requestKey);

  /** 이 판으로 되돌리기 — 지난 버전의 내용으로 새 버전 */
  Saved revert(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      int toVersion,
      RequestLedgerPort.@Nullable Key requestKey);

  /** 되살리기 */
  Moved restore(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      RequestLedgerPort.@Nullable Key requestKey);
}
