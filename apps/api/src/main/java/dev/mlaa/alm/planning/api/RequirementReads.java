package dev.mlaa.alm.planning.api;

import dev.mlaa.alm.planning.api.RequirementDtos.AreaPage;
import dev.mlaa.alm.planning.api.RequirementDtos.RequirementPage;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 요구 · 기능 영역 목록을 읽는 자리 — 화면의 조회와 같은 연산. 권한 판정 · 거부 감사는 구현이 한다 */
public interface RequirementReads {

  /** 요구 목록 */
  RequirementPage requirements(
      CurrentAccount current,
      UUID projectId,
      @Nullable String classification,
      @Nullable String areaId,
      @Nullable String release,
      @Nullable String moscow,
      @Nullable String state,
      boolean includeDiscarded,
      @Nullable String only,
      @Nullable String include,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size);

  /** 기능 영역 목록 */
  AreaPage areas(
      CurrentAccount current, UUID projectId, boolean includeDiscarded, @Nullable String use);
}
