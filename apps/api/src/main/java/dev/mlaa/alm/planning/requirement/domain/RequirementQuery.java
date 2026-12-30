package dev.mlaa.alm.planning.requirement.domain;

import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 요구 목록의 조건. 조회와 건수에 같은 조건을 적용한다.
 *
 * @param qualityAreas 적용 분야 — 하나라도 겹치면 남긴다(비면 거르지 않음)
 * @param parentId 이 요구를 지금 상위로 둔 하위 요구만
 * @param areaId 지금 버전의 기능 영역 칸(req.group)이 이 기능 영역인 요구만
 */
public record RequirementQuery(
    @Nullable String classification,
    @Nullable String release,
    @Nullable String moscow,
    @Nullable String state,
    boolean includeDiscarded,
    @Nullable String only,
    @Nullable String search,
    List<Order> orders,
    List<String> qualityAreas,
    @Nullable UUID parentId,
    @Nullable UUID areaId) {

  public RequirementQuery(
      @Nullable String classification,
      @Nullable String release,
      @Nullable String moscow,
      @Nullable String state,
      boolean includeDiscarded,
      @Nullable String only,
      @Nullable String search,
      List<Order> orders) {
    this(
        classification,
        release,
        moscow,
        state,
        includeDiscarded,
        only,
        search,
        orders,
        List.of(),
        null,
        null);
  }

  /** 허용된 열과 방향만 매퍼로 전달한다. */
  public record Order(String field, boolean descending) {}
}
