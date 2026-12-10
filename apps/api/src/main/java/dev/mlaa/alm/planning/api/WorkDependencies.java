package dev.mlaa.alm.planning.api;

import dev.mlaa.alm.planning.api.WorkDtos.DependencyCreate;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyCreated;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyEnd;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyEnded;
import dev.mlaa.alm.planning.api.WorkDtos.WorkDependencyPage;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 작업 의존을 읽고 잇고 끊는 자리 — 화면과 같은 연산이다. */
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

  /** 작업 의존 끊기 */
  DependencyEnded end(
      CurrentAccount current,
      UUID dependencyId,
      DependencyEnd request,
      RequestLedgerPort.@Nullable Key requestKey);

  /** 의존 줄의 뒤 작업 — 없으면 null. 권한은 보지 않는다(끊기가 판정한다). 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다 */
  @Nullable UUID successorOf(UUID dependencyId);
}
