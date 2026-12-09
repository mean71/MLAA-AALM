package dev.mlaa.alm.planning.api;

import dev.mlaa.alm.planning.api.WorkDtos.WorkItemPage;
import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 작업 목록을 읽는 자리 — 화면과 같은 연산이다. */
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
}
