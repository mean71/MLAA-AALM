package dev.mlaa.agent.write;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * 에이전트가 보낸 글 칸 검사 — 한 칸의 길이 상한과 비밀값 모양(키 · 토큰 · 개인 키 꼴)만 거절한다. 경로 · 코드 모양은 받는다(사람 길과 같은 값으로 저장된다).
 *
 * <p>거절 글에 보낸 값을 되풀이하지 않는다.
 */
@Component
public class TextGuard {

  /** 글 한 칸의 길이 상한 — 종류 정의의 가장 긴 글 칸과 같다 */
  public static final int MAX_TEXT = 20000;

  private static final List<Pattern> SECRETS =
      List.of(
          Pattern.compile("-----BEGIN [A-Z ]*PRIVATE KEY-----"),
          Pattern.compile("\\b(AKIA|ASIA)[0-9A-Z]{16}\\b"),
          Pattern.compile("\\bgh[pousr]_[A-Za-z0-9]{36,}"),
          Pattern.compile("\\bgithub_pat_[A-Za-z0-9_]{40,}"),
          Pattern.compile("\\bsk-[A-Za-z0-9_-]{20,}"),
          Pattern.compile("\\bxox[abprs]-[A-Za-z0-9-]{10,}"),
          Pattern.compile("\\bAIza[0-9A-Za-z_-]{35}\\b"),
          Pattern.compile("\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}"),
          Pattern.compile("(?i)\\bbearer\\s+[A-Za-z0-9._~+/-]{30,}=*"));

  /** 인자의 모든 글을 검사한다 — 걸리면 422로 거절한다 */
  public void check(Map<String, Object> arguments) {
    walk("", arguments);
  }

  private void walk(String path, Object value) {
    if (value instanceof String text) {
      verify(path, text);
    } else if (value instanceof Map<?, ?> map) {
      map.forEach((key, child) -> walk(path + "/" + key, child));
    } else if (value instanceof List<?> list) {
      for (int i = 0; i < list.size(); i++) {
        walk(path + "/" + i, list.get(i));
      }
    }
  }

  private static void verify(String path, String text) {
    if (text.length() > MAX_TEXT) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, path, "글 한 칸은 " + MAX_TEXT + "자까지입니다");
    }
    for (Pattern secret : SECRETS) {
      if (secret.matcher(text).find()) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, path, "비밀값 모양의 글(키 · 토큰 · 개인 키)은 받지 않습니다");
      }
    }
  }
}
