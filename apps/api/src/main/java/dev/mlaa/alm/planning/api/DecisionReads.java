package dev.mlaa.alm.planning.api;

import dev.mlaa.alm.planning.api.DecisionDtos.DecisionPage;
import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 결정 목록을 읽는 자리 — 화면과 같은 연산이다. */
public interface DecisionReads {

  /** 결정 목록 */
  DecisionPage list(
      CurrentAccount current,
      UUID projectId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      int page,
      int size);
}
