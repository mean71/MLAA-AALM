package dev.mlaa.reporting.docs.domain;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.common.Ids;
import java.time.OffsetDateTime;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

/** 요구사항 정의서의 요구 상태 — 승인은 저장 값이 아니라 지금 버전이 승인본이라는 사실에서 계산한다. */
class RequirementLineTests {

  private static RequirementLine line(@Nullable String status, boolean approved) {
    return new RequirementLine(
        Ids.next(),
        "REQ-0001",
        1,
        approved,
        "제목",
        "기능",
        status,
        null,
        OffsetDateTime.parse("2026-12-15T00:00:00Z"),
        0,
        null,
        null,
        0,
        0,
        null);
  }

  @Test
  void 지금_버전이_승인본이면_저장_값이_후보여도_승인이다() {
    assertThat(line("후보", true).display()).isEqualTo("승인");
    assertThat(line(null, true).display()).isEqualTo("승인");
  }

  @Test
  void 승인본이_아니면_후보이고_옛_저장_값_승인은_따르지_않는다() {
    assertThat(line("후보", false).display()).isEqualTo("후보");
    assertThat(line(null, false).display()).isEqualTo("후보");
    assertThat(line("승인", false).display()).isEqualTo("후보");
  }

  @Test
  void 보류와_폐기는_승인본이어도_고른_값_그대로다() {
    assertThat(line("보류", true).display()).isEqualTo("보류");
    assertThat(line("폐기", true).display()).isEqualTo("폐기");
    assertThat(line("보류", false).display()).isEqualTo("보류");
  }
}
