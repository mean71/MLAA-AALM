package dev.mlaa.alm.planning.api;

import dev.mlaa.alm.planning.api.AssignmentDtos.AssignmentView;
import dev.mlaa.alm.planning.api.AssignmentDtos.Write;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 기록의 담당을 읽고 정하는 자리 — 화면과 같은 연산이다. */
public interface Assignments {

  /** 기록의 직접 담당과 보이는 담당 */
  AssignmentView get(CurrentAccount current, UUID recordId);

  /** 담당 정하기 · 바꾸기 · 풀기 */
  AssignmentView write(
      CurrentAccount current,
      UUID recordId,
      Write request,
      RequestLedgerPort.@Nullable Key requestKey);
}
