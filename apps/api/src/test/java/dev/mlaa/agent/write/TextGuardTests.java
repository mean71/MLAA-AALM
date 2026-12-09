package dev.mlaa.agent.write;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 글 거르기 — 비밀값 모양과 긴 글만 거절하고 경로 · 코드는 받는다. 비밀 모양은 시험 안에서 조립해 저장소에 남기지 않는다. */
class TextGuardTests {

  private final TextGuard guard = new TextGuard();

  @Test
  void 경로와_코드_모양은_받는다() {
    assertThatCode(() ->
            guard.check(
                Map.of(
                    "summary",
                    "C:/work/app/src/Main.java 의 if (a > b) { return x; }",
                    "items",
                    List.of("/etc/hosts", "SELECT * FROM t WHERE id = 1"))))
        .doesNotThrowAnyException();
  }

  @Test
  void 비밀값_모양은_어디에_있든_거절하고_값을_되풀이하지_않는다() {
    String key = "AK" + "IA" + "A".repeat(16);
    Map<String, Object> nested = Map.of("a", List.of(Map.of("note", "키는 " + key + " 입니다")));
    assertThatThrownBy(() -> guard.check(nested))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.VALUE_CHECK_FAILED);
              assertThat(String.valueOf(e.getMessage())).doesNotContain(key);
            });
    String pem = "-----BEGIN " + "RSA PRIVATE KEY-----";
    assertThatThrownBy(() -> guard.check(Map.of("body", pem))).isInstanceOf(MlaaException.class);
    String bearer = "Bearer " + "x".repeat(40);
    assertThatThrownBy(() -> guard.check(Map.of("body", bearer))).isInstanceOf(MlaaException.class);
  }

  @Test
  void 한_칸이_이만_자를_넘으면_거절한다() {
    assertThatCode(() -> guard.check(Map.of("t", "가".repeat(TextGuard.MAX_TEXT))))
        .doesNotThrowAnyException();
    assertThatThrownBy(() -> guard.check(Map.of("t", "가".repeat(TextGuard.MAX_TEXT + 1))))
        .isInstanceOf(MlaaException.class);
  }
}
