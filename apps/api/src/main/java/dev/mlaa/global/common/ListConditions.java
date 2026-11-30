package dev.mlaa.global.common;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * 목록 조회의 공통 조건 — 찾기 글자 · 정렬 · 쪽.
 *
 * <p>정렬은 목록마다 허용한 열만 받는다(SQL에는 열 이름이 아니라 미리 정한 선택지로 간다). 열 규칙 거르기와 묶기는 연산 이름과 응답 모양이 계약에 정해지기 전까지
 * 받지 않는다 — 조용히 무시하면 거른 것처럼 보이므로 거부한다.
 *
 * @param search 찾기 글자(앞뒤 공백 없앰, 비면 없음)
 * @param orders 정렬(앞의 것이 먼저)
 * @param page 쪽 번호(1부터)
 * @param size 쪽 크기
 */
public record ListConditions(@Nullable String search, List<Order> orders, int page, int size) {

  private static final int MAX_PAGE_SIZE = 100;
  private static final Pattern COMMA = Pattern.compile(",");

  /**
   * 정렬 하나.
   *
   * @param field 응답의 열 이름
   * @param descending 내림인가
   */
  public record Order(String field, boolean descending) {}

  /** 건너뛸 줄 수 */
  public long offset() {
    return (long) (page - 1) * size;
  }

  /**
   * 요청 값을 읽는다.
   *
   * @param sortable 정렬을 허용하는 열
   */
  public static ListConditions of(
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size,
      Set<String> sortable) {
    if (filter != null && filter.stream().anyMatch(f -> f != null && !f.isBlank())) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/filter", "열 규칙 거르기는 아직 지원하지 않습니다");
    }
    if (group != null && !group.isBlank()) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/group", "묶기는 아직 지원하지 않습니다");
    }
    String text = search == null || search.isBlank() ? null : search.strip();
    if (text != null && text.length() > 200) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/q", "찾기 글자는 200자까지입니다");
    }
    List<Order> orders = new ArrayList<>();
    if (sort != null && !sort.isBlank()) {
      for (String part : COMMA.split(sort, -1)) {
        String token = part.strip();
        boolean descending = token.startsWith("-");
        String field = descending ? token.substring(1) : token;
        if (!sortable.contains(field) || orders.stream().anyMatch(o -> o.field().equals(field))) {
          throw MlaaException.field(
              ErrorCode.VALUE_CHECK_FAILED, "/sort", "정렬할 수 없는 열입니다: " + field);
        }
        orders.add(new Order(field, descending));
      }
    }
    int limit = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
    return new ListConditions(text, List.copyOf(orders), Math.max(1, page), limit);
  }
}
