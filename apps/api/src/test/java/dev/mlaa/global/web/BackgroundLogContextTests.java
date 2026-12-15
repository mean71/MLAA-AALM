package dev.mlaa.global.web;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.common.LogFields;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;

/** 요청 밖에서 도는 일의 로그 칸 — 돌 때마다 새 번호, 요청 안에서 맡긴 일은 그 요청의 칸을 이음, 끝나면 스레드의 칸을 되돌림 */
class BackgroundLogContextTests {

  private final BackgroundLogContext decorator = new BackgroundLogContext();

  @AfterEach
  void clear() {
    MDC.clear();
  }

  private static Map<String, String> fields() {
    Map<String, String> copy = MDC.getCopyOfContextMap();
    return copy == null ? Map.of() : copy;
  }

  @Test
  void 요청_밖에서_맡긴_일은_돌_때마다_새_번호와_서버_주체를_받는다() {
    List<Map<String, String>> runs = new ArrayList<>();
    Runnable job = decorator.decorate(() -> runs.add(fields()));

    job.run();
    job.run();

    assertThat(runs.get(0).get(LogFields.ACTOR_KIND)).isEqualTo(LogFields.ACTOR_SERVER);
    assertThat(runs.get(0).get(LogFields.REQUEST_ID)).isNotBlank();
    assertThat(runs.get(1).get(LogFields.REQUEST_ID))
        .isNotBlank()
        .isNotEqualTo(runs.get(0).get(LogFields.REQUEST_ID));
  }

  @Test
  void 요청_안에서_맡긴_일은_그_요청의_칸을_잇는다() {
    LogFields.open("요청-1");
    MDC.put(LogFields.ACCOUNT_ID, "계정-1");
    List<Map<String, String>> runs = new ArrayList<>();
    Runnable job = decorator.decorate(() -> runs.add(fields()));
    MDC.clear();

    job.run();

    assertThat(runs.get(0))
        .containsEntry(LogFields.REQUEST_ID, "요청-1")
        .containsEntry(LogFields.ACCOUNT_ID, "계정-1")
        .containsEntry(LogFields.ACTOR_KIND, LogFields.ACTOR_NONE);
  }

  @Test
  void 끝나면_스레드의_칸을_맡기_전으로_되돌린다() {
    Runnable job = decorator.decorate(() -> MDC.put(LogFields.ACCOUNT_ID, "남으면-안-됨"));
    MDC.put("other", "그대로");

    job.run();

    assertThat(fields()).containsExactly(Map.entry("other", "그대로"));
  }
}
