package dev.mlaa.foundation.auth.service;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.jspecify.annotations.Nullable;

/** 방금 낸 새 쌍을 앞 새로 고침 토큰으로만 열 수 있게 봉한다(AES-GCM). 열쇠는 앞 토큰에서 나오고 어디에도 두지 않는다 — DB만으로는 열 수 없다. */
final class ReissueSeal {

  private static final SecureRandom RANDOM = new SecureRandom();
  private static final int NONCE = 12;

  private ReissueSeal() {}

  static byte[] seal(String previousToken, String value) {
    byte[] nonce = new byte[NONCE];
    RANDOM.nextBytes(nonce);
    byte[] body =
        run(Cipher.ENCRYPT_MODE, previousToken, nonce, value.getBytes(StandardCharsets.UTF_8));
    if (body == null) {
      throw new IllegalStateException("새 쌍을 봉하지 못했다");
    }
    byte[] sealed = Arrays.copyOf(nonce, NONCE + body.length);
    System.arraycopy(body, 0, sealed, NONCE, body.length);
    return sealed;
  }

  static @Nullable String open(String previousToken, byte[] sealed) {
    if (sealed.length <= NONCE) {
      return null;
    }
    byte[] value =
        run(
            Cipher.DECRYPT_MODE,
            previousToken,
            Arrays.copyOf(sealed, NONCE),
            Arrays.copyOfRange(sealed, NONCE, sealed.length));
    return value == null ? null : new String(value, StandardCharsets.UTF_8);
  }

  private static byte @Nullable [] run(int mode, String token, byte[] nonce, byte[] input) {
    try {
      byte[] key =
          MessageDigest.getInstance("SHA-256")
              .digest(("reissue\0" + token).getBytes(StandardCharsets.UTF_8));
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
      return cipher.doFinal(input);
    } catch (GeneralSecurityException e) {
      return null;
    }
  }
}
