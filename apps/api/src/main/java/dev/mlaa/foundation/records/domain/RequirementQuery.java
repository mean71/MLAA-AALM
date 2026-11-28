package dev.mlaa.foundation.records.domain;

import java.util.List;
import org.jspecify.annotations.Nullable;

/** 요구 목록의 조건. 조회와 건수에 같은 조건을 적용한다. */
public record RequirementQuery(
    @Nullable String classification,
    @Nullable String release,
    @Nullable String moscow,
    @Nullable String state,
    boolean includeDiscarded,
    @Nullable String only,
    @Nullable String search,
    List<Order> orders) {
  /** 허용된 열과 방향만 매퍼로 전달한다. */
  public record Order(String field, boolean descending) {}
}
