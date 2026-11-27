package dev.mlaa.foundation.auth.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 패스키 의식(시작 → 끝)의 도전값을 잠깐 맡아 둔다 — 한 번만 꺼낼 수 있고 5분이 지나면 없어진다.
 *
 * <p>검증 부품은 도전값을 저장하지 않고 같은 도전값을 두 번 받아도 막지 않는다. 한 번만 쓰이게 하는 것은 이 저장소의 일이다. 서버 메모리에 두므로 서버가 한 대일 때만
 * 맞다(여러 대가 되면 함께 보는 저장소로 옮긴다).
 */
@Component
class CeremonyStore {

  static final Duration LIFETIME = Duration.ofMinutes(5);

  /**
   * 맡아 둔 것.
   *
   * @param options 시작 때 내준 선택지(검증 부품의 형)
   * @param binding 이 의식이 묶인 값(등록이면 등록 코드의 해시 — 다른 코드로 끝내지 못하게)
   * @param expiresAt 기한
   */
  record Entry(Object options, @Nullable String binding, Instant expiresAt) {}

  private final Map<String, Entry> entries = new ConcurrentHashMap<>();
  private final Clock clock;

  CeremonyStore(Clock clock) {
    this.clock = clock;
  }

  Instant put(String id, Object options, @Nullable String binding) {
    Instant now = clock.instant();
    entries.values().removeIf(entry -> entry.expiresAt().isBefore(now));
    Instant expiresAt = now.plus(LIFETIME);
    entries.put(id, new Entry(options, binding, expiresAt));
    return expiresAt;
  }

  /** 꺼내면서 지운다. 없거나 기한이 지났으면 null */
  @Nullable Entry take(String id) {
    Entry entry = entries.remove(id);
    if (entry == null || entry.expiresAt().isBefore(clock.instant())) {
      return null;
    }
    return entry;
  }
}
