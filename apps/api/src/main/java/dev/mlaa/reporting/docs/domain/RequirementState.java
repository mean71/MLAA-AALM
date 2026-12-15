package dev.mlaa.reporting.docs.domain;

import org.jspecify.annotations.Nullable;

/**
 * 보이는 요구 상태 — 문서(요구사항 정의서 · 요구사항 추적표)가 함께 쓰는 한 식. 요구 목록 · 상세 화면도 같은 식으로 보인다.
 *
 * <p>상태는 후보 · 보류 · 폐기 가운데 고르고, 승인은 저장하지 않는다 — 지금 버전이 승인본이라는 사실에서 계산한다.
 */
public final class RequirementState {

  private RequirementState() {}

  /**
   * 보이는 요구 상태를 계산한다.
   *
   * @param status 저장된 요구 상태(후보 · 보류 · 폐기 — 옛 값이나 빈 값일 수 있다)
   * @param approved 지금 버전이 승인본인가
   * @return 보류 · 폐기는 고른 값 그대로, 지금 버전이 승인본이면 승인, 그 밖은 후보
   */
  public static String display(@Nullable String status, boolean approved) {
    if ("폐기".equals(status) || "보류".equals(status)) {
      return status;
    }
    return approved ? "승인" : "후보";
  }
}
