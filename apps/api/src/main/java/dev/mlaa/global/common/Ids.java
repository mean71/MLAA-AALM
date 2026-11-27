package dev.mlaa.global.common;

import java.security.SecureRandom;
import java.util.UUID;

/** ID는 응용이 만든다 — 시각이 앞에 든 UUID(v7)라 만든 차례대로 놓인다. */
public final class Ids {

  private static final SecureRandom RANDOM = new SecureRandom();

  private Ids() {}

  public static UUID next() {
    return at(System.currentTimeMillis());
  }

  static UUID at(long epochMillis) {
    byte[] random = new byte[10];
    RANDOM.nextBytes(random);
    long high = (epochMillis << 16) | 0x7000L | (((random[0] & 0x0FL) << 8) | (random[1] & 0xFFL));
    long low = 0x8000000000000000L | ((random[2] & 0x3FL) << 56);
    for (int i = 3; i < 10; i++) {
      low |= (random[i] & 0xFFL) << (8 * (9 - i));
    }
    return new UUID(high, low);
  }
}
