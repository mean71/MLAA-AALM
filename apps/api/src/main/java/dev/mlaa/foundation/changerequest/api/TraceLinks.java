package dev.mlaa.foundation.changerequest.api;

import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.End;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Ended;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Linked;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Page;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Write;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 추적 링크를 잇고 읽는 자리 — 화면과 같은 연산이다. */
public interface TraceLinks {

  /** 추적 링크 잇기 */
  Linked link(CurrentAccount current, Write request, RequestLedgerPort.@Nullable Key requestKey);

  /** 추적 링크 끊기 — 지우지 않고 끊은 때를 적는다 */
  Ended end(
      CurrentAccount current, UUID id, End request, RequestLedgerPort.@Nullable Key requestKey);

  /** 링크의 출발 기록 — 없으면 null. 권한은 보지 않는다(끊기가 판정한다). 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다 */
  @Nullable UUID sourceOf(UUID id);

  /** 기록의 추적 링크 — incoming이면 이 기록을 가리키는 쪽 */
  Page list(CurrentAccount current, UUID recordId, boolean incoming, boolean withEnded);
}
