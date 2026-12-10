package dev.mlaa.alm.planning.api;

import dev.mlaa.alm.planning.api.WorkDtos.NextWorkPage;
import dev.mlaa.alm.planning.api.WorkDtos.WorkItemPage;
import dev.mlaa.alm.planning.api.WorkDtos.WorkStatus;
import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 작업 목록 · 다음 작업 · 진행 상태를 읽는 자리 — 화면과 같은 연산이다. */
public interface WorkItemReads {

  /** 작업 목록 */
  WorkItemPage list(
      CurrentAccount current,
      UUID projectId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      int page,
      int size);

  /** 다음 작업 */
  NextWorkPage next(CurrentAccount current, UUID projectId, int page, int size);

  /** 작업 하나의 진행 상태와 기다리는 이유 */
  WorkStatus status(CurrentAccount current, UUID recordId);
}
