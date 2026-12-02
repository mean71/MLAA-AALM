package dev.mlaa.global.common;

import dev.mlaa.global.config.AuthProperties;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/**
 * 값을 저장하기 전에 해시한다 — 원문은 저장하지 않는다.
 *
 * <p>짧은 값(인증번호 · 복구 코드 · 주소)은 서버 비밀을 섞어({@link #keyed}) 표가 새도 맞춰 볼 수 없게 하고, 긴 난수(흐름 값 · 세션 토큰 · 초대
 * 코드)는 그대로 해시한다({@link #plain}).
 */
@Component
public class CodeHasher {

  private static final SecureRandom RANDOM = new SecureRandom();

  private final SecretKeySpec key;

  CodeHasher(AuthProperties properties) {
    this.key =
        new SecretKeySpec(properties.codeHashKey().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
  }

  /** 서버 비밀을 섞은 해시(32바이트). use는 쓰임을 가르는 낱말이다 — 같은 값도 쓰임이 다르면 해시가 다르다 */
  public byte[] keyed(String use, String value) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(key);
      mac.update(use.getBytes(StandardCharsets.UTF_8));
      mac.update((byte) 0);
      return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException | InvalidKeyException e) {
      throw new IllegalStateException("해시를 만들지 못했다", e);
    }
  }

  /** 긴 난수의 해시(32바이트) */
  public byte[] plain(String value) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("해시를 만들지 못했다", e);
    }
  }

  /** 추측할 수 없는 값(32바이트를 글로) — 흐름 값 · 세션 토큰 */
  public String randomToken() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  /** 숫자 여섯 자리 */
  public String randomDigits() {
    return String.format("%06d", RANDOM.nextInt(1_000_000));
  }

  public static boolean same(byte[] a, byte[] b) {
    return MessageDigest.isEqual(a, b);
  }

  public static String hex(byte[] bytes) {
    return HexFormat.of().formatHex(bytes);
  }
}
