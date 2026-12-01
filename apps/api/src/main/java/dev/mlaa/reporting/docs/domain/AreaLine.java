package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 기능 영역(요구사항 문서) 하나 — 정의서의 묶음.
 *
 * @param id 기능 영역
 * @param no 기록 번호
 * @param title 이름
 * @param status 지금 판의 저장 상태(후보 · 보류 · 폐기 — 옛 값은 승인일 수 있다)
 * @param approved 지금 판이 승인본인가
 */
public record AreaLine(
    UUID id, String no, @Nullable String title, @Nullable String status, boolean approved) {

  /** 보이는 상태 — 기능 영역 목록과 같은 식: 보류 · 폐기는 그대로, 지금 판이 승인됐으면 승인, 그 밖은 후보 */
  public String display() {
    if ("폐기".equals(status) || "보류".equals(status)) {
      return status;
    }
    return approved || "승인".equals(status) ? "승인" : "후보";
  }
}
