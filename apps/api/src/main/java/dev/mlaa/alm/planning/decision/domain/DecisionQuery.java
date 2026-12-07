package dev.mlaa.alm.planning.decision.domain;

import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * 결정 목록의 조건.
 *
 * @param search 찾기 글자(번호 · 제목 · 맥락)
 * @param rules 열 규칙
 * @param orders 정렬
 */
public record DecisionQuery(@Nullable String search, List<Rule> rules, List<Order> orders) {

  /**
   * 열 규칙 하나 — 그 열의 값이 값들 가운데 있거나(없거나).
   *
   * @param column 열(dec.status · dec.owner · superseded)
   * @param negated 「아닌 것」인가
   * @param values 값들
   */
  public record Rule(String column, boolean negated, List<String> values) {}

  /**
   * 정렬 하나.
   *
   * @param field 열
   * @param descending 내림인가
   */
  public record Order(String field, boolean descending) {}
}
