package dev.mlaa.foundation.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.foundation.auth.config.LoginLimitProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** 패스키 도전값 저장소 — 한 번만 꺼냄 · 수명 · 개수 상한(오래된 것부터 버림). */
class CeremonyStoreTests {

  /** 손으로 돌리는 시계 */
  private static final class HandClock extends Clock {
    private Instant now = Instant.parse("2026-12-15T00:00:00Z");

    void forward(Duration amount) {
      now = now.plus(amount);
    }

    @Override
    public Instant instant() {
      return now;
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }
  }

  private final HandClock clock = new HandClock();

  private CeremonyStore store(int capacity) {
    return new CeremonyStore(clock, new LoginLimitProperties(120, capacity));
  }

  @Test
  void 한_번만_꺼낼_수_있다() {
    CeremonyStore store = store(10);
    store.put("a", "선택지", "묶인 값");

    CeremonyStore.Entry first = store.take("a");

    assertThat(first).isNotNull();
    assertThat(first.options()).isEqualTo("선택지");
    assertThat(first.binding()).isEqualTo("묶인 값");
    assertThat(store.take("a")).isNull();
  }

  @Test
  void 수명이_지나면_꺼낼_수_없다() {
    CeremonyStore store = store(10);
    Instant expiresAt = store.put("a", "선택지", null);
    assertThat(expiresAt).isEqualTo(clock.instant().plus(CeremonyStore.LIFETIME));

    clock.forward(CeremonyStore.LIFETIME.plusSeconds(1));

    assertThat(store.take("a")).isNull();
  }

  @Test
  void 수명이_지난_것은_새로_넣을_때_버린다() {
    CeremonyStore store = store(10);
    store.put("old-1", "선택지", null);
    store.put("old-2", "선택지", null);
    clock.forward(Duration.ofMinutes(1));
    store.put("fresh", "선택지", null);
    assertThat(store.size()).isEqualTo(3);

    // 앞의 둘만 수명이 지난 때
    clock.forward(CeremonyStore.LIFETIME.minusSeconds(30));
    store.put("new", "선택지", null);

    assertThat(store.size()).isEqualTo(2);
    assertThat(store.take("old-1")).isNull();
    assertThat(store.take("fresh")).isNotNull();
    assertThat(store.take("new")).isNotNull();
  }

  @Test
  void 상한에_닿으면_가장_오래된_것부터_버린다() {
    CeremonyStore store = store(3);
    store.put("1", "선택지", null);
    store.put("2", "선택지", null);
    store.put("3", "선택지", null);

    store.put("4", "선택지", null);
    store.put("5", "선택지", null);

    assertThat(store.size()).isEqualTo(3);
    assertThat(store.take("1")).isNull();
    assertThat(store.take("2")).isNull();
    assertThat(store.take("3")).isNotNull();
    assertThat(store.take("4")).isNotNull();
    assertThat(store.take("5")).isNotNull();
  }

  @Test
  void 시작만_거듭_불러도_상한을_넘지_않는다() {
    CeremonyStore store = store(100);

    for (int i = 0; i < 10_000; i++) {
      store.put("id-" + i, "선택지", null);
    }

    assertThat(store.size()).isEqualTo(100);
    assertThat(store.take("id-9999")).isNotNull();
    assertThat(store.take("id-9899")).isNull();
  }

  @Test
  void 같은_이름으로_다시_넣으면_새것이_남는다() {
    CeremonyStore store = store(2);
    store.put("a", "옛 선택지", null);
    store.put("b", "선택지", null);

    store.put("a", "새 선택지", null);

    assertThat(store.size()).isEqualTo(2);
    CeremonyStore.Entry entry = store.take("a");
    assertThat(entry).isNotNull();
    assertThat(entry.options()).isEqualTo("새 선택지");
    assertThat(store.take("b")).isNotNull();
  }

  @Test
  void 상한이_1보다_작으면_만들지_않는다() {
    assertThatThrownBy(() -> store(0)).isInstanceOf(IllegalArgumentException.class);
  }
}
