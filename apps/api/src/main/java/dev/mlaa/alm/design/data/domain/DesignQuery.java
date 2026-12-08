package dev.mlaa.alm.design.data.domain;

import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * 데이터 설계 목록의 조건 — 테이블 목록과 무결성 규칙이 함께 쓴다(쓰지 않는 칸은 null).
 *
 * @param search 찾기 글자(번호 · 제목 · 칸 값)
 * @param subject 주제 영역(「주제 영역 미정」이면 빈 주제 영역)
 * @param store 저장 위치(아키텍처 요소 기록)
 * @param state 상태(초안 · 승인 · 폐기)
 * @param kind 무결성 종류
 * @param where 강제 위치(「DB 밖에서만 지킴」은 서비스 · 검사기)
 * @param only 빠진 것만(강제 위치 없음 · DB 밖에서만 지킴)
 * @param orders 정렬
 */
public record DesignQuery(
    @Nullable String search,
    @Nullable String subject,
    @Nullable String store,
    @Nullable String state,
    @Nullable String kind,
    @Nullable String where,
    @Nullable String only,
    List<Order> orders) {

  /**
   * 정렬 하나.
   *
   * @param field 열(no · title · subject)
   * @param descending 내림인가
   */
  public record Order(String field, boolean descending) {}
}
