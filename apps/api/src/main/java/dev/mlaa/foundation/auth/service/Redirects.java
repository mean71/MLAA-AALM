package dev.mlaa.foundation.auth.service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.jspecify.annotations.Nullable;

/** 프로그램으로 돌아가는 주소 — 검사를 지난 루프백 주소(물음 없음)에만 값을 붙인다. 발급자를 함께 싣는다 */
public final class Redirects {

  private Redirects() {}

  public static String back(
      String redirectUri, String key, String value, @Nullable String state, String issuer) {
    return redirectUri
        + "?"
        + key
        + "="
        + encode(value)
        + (state == null ? "" : "&state=" + encode(state))
        + "&iss="
        + encode(issuer);
  }

  private static String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }
}
