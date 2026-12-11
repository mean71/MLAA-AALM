package dev.mlaa.foundation.auth.domain;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Set;
import org.jspecify.annotations.Nullable;

/**
 * 돌아갈 주소 검사 — 이 PC(루프백)의 http 주소만 받는다. 글자 앞머리를 견주지 않고 주소를 나눠 본다: 호스트는 정확히 셋 가운데 하나, 사용자 정보 · 조각 ·
 * 물음 없음, 경로는 등록한 경로 그대로, 포트만 아무 값.
 */
public final class LoopbackRedirect {

  private static final Set<String> HOSTS = Set.of("localhost", "127.0.0.1", "[::1]");

  private LoopbackRedirect() {}

  public static boolean allowed(@Nullable String value, String registeredPath) {
    if (value == null || value.length() > 500) {
      return false;
    }
    URI uri;
    try {
      uri = new URI(value).parseServerAuthority();
    } catch (URISyntaxException e) {
      return false;
    }
    String host = uri.getHost();
    int port = uri.getPort();
    return "http".equals(uri.getScheme())
        && host != null
        && HOSTS.contains(host)
        && (port == -1 || (port > 0 && port <= 65535))
        && (host + (port == -1 ? "" : ":" + port)).equals(uri.getRawAuthority())
        && uri.getRawQuery() == null
        && uri.getRawFragment() == null
        && registeredPath.equals(uri.getRawPath());
  }
}
