package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.auth.config.LoginLimitProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 패스키 의식(시작 → 끝)의 도전값을 잠깐 맡아 둔다 — 한 번만 꺼낼 수 있고 5분이 지나면 없어진다.
 *
 * <p>검증 부품은 도전값을 저장하지 않고 같은 도전값을 두 번 받아도 막지 않는다. 한 번만 쓰이게 하는 것은 이 저장소의 일이다. 서버 메모리에 두므로 서버가 한 대일 때만
 * 맞다(여러 대가 되면 함께 보는 저장소로 옮긴다).
 *
 * <p>맡아 두는 수에는 상한이 있다 — 시작만 거듭 부르고 끝내지 않는 요청이 메모리를 채우지 못하게, 상한에 닿으면 가장 오래된 것부터 버린다. 버려진 의식은 끝낼 때
 * 기한이 지난 것과 같이 실패하고, 다시 시작하면 된다.
 */
@Component
class CeremonyStore {

  static final Duration LIFETIME = Duration.ofMinutes(5);

  private static final Logger LOG = LoggerFactory.getLogger(CeremonyStore.class);

  /**
   * 맡아 둔 것.
   *
   * @param options 시작 때 내준 선택지(검증 부품의 형)
   * @param binding 이 의식이 묶인 값(등록이면 등록 코드의 해시 — 다른 코드로 끝내지 못하게)
   * @param expiresAt 기한
   */
  record Entry(Object options, @Nullable String binding, Instant expiresAt) {}

  /** 넣은 차례대로 — 수명이 모두 같아 넣은 차례가 곧 기한이 지나는 차례다 */
  private final Map<String, Entry> entries = new LinkedHashMap<>();

  private final Clock clock;
  private final int capacity;
  private @Nullable Instant warnedMinute;

  CeremonyStore(Clock clock, LoginLimitProperties limits) {
    if (limits.ceremonyCapacity() < 1) {
      throw new IllegalArgumentException("도전값 저장소의 상한은 1 이상이어야 한다");
    }
    this.clock = clock;
    this.capacity = limits.ceremonyCapacity();
  }

  synchronized Instant put(String id, Object options, @Nullable String binding) {
    Instant now = clock.instant();
    entries.remove(id);
    Iterator<Entry> oldest = entries.values().iterator();
    while (oldest.hasNext() && oldest.next().expiresAt().isBefore(now)) {
      oldest.remove();
    }
    int evicted = 0;
    oldest = entries.values().iterator();
    while (entries.size() >= capacity && oldest.hasNext()) {
      oldest.next();
      oldest.remove();
      evicted++;
    }
    if (evicted > 0) {
      warnOncePerMinute(now);
    }
    Instant expiresAt = now.plus(LIFETIME);
    entries.put(id, new Entry(options, binding, expiresAt));
    return expiresAt;
  }

  /** 꺼내면서 지운다. 없거나 기한이 지났으면 null */
  synchronized @Nullable Entry take(String id) {
    Entry entry = entries.remove(id);
    if (entry == null || entry.expiresAt().isBefore(clock.instant())) {
      return null;
    }
    return entry;
  }

  /** 지금 맡아 둔 수(기한이 지났지만 아직 버리지 않은 것 포함) */
  synchronized int size() {
    return entries.size();
  }

  /** 상한에 닿아 버린 것은 1분에 한 줄만 남긴다 — 무엇을 버렸는지는 적지 않는다 */
  private void warnOncePerMinute(Instant now) {
    Instant minute = now.truncatedTo(ChronoUnit.MINUTES);
    if (!minute.equals(warnedMinute)) {
      warnedMinute = minute;
      LOG.warn("패스키 도전값 저장소가 상한({})에 닿아 오래된 것부터 버렸다", capacity);
    }
  }
}
