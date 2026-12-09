package dev.mlaa.foundation.changerequest.api;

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

  /** 기록의 추적 링크 — incoming이면 이 기록을 가리키는 쪽 */
  Page list(CurrentAccount current, UUID recordId, boolean incoming, boolean withEnded);
}
