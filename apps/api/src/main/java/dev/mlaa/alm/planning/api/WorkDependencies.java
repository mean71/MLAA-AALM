package dev.mlaa.alm.planning.api;

import dev.mlaa.alm.planning.api.WorkDtos.DependencyCreate;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyCreated;
import dev.mlaa.alm.planning.api.WorkDtos.WorkDependencyPage;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 작업 의존을 읽고 잇는 자리 — 화면과 같은 연산이다. */
public interface WorkDependencies {

  /** 작업 의존 목록 */
  WorkDependencyPage list(
      CurrentAccount current, UUID recordId, boolean includeEnded, int page, int size);

  /** 작업 의존 잇기 */
  DependencyCreated link(
      CurrentAccount current,
      UUID recordId,
      DependencyCreate request,
      RequestLedgerPort.@Nullable Key requestKey);
}
