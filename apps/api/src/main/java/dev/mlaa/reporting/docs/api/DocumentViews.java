package dev.mlaa.reporting.docs.api;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.reporting.docs.dto.DocumentDtos.DocumentView;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 문서 보기를 읽는 자리 — 화면과 같은 연산이다. */
public interface DocumentViews {

  /** 문서 보기 — 절과 커서를 주면 그 절을 이어 받는다 */
  DocumentView view(
      CurrentAccount current,
      UUID projectId,
      String formName,
      @Nullable String section,
      @Nullable String cursor);
}
