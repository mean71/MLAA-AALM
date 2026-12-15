package dev.mlaa.global.config;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.regex.Pattern;

/** 모든 메일에 같이 붙는 것 — 보낸이 머리(이름 + 주소)와 본문 끝의 답장 안내. 발송기 둘(실제 발송 · 로그)이 함께 쓴다. */
final class MailEnvelope {

  /** 본문 끝에 붙는 줄 — 보내는 주소는 보내기 전용이다 */
  static final String NO_REPLY_NOTICE =
      "이 주소는 답장을 받지 않습니다. 문의는 서비스에 로그인한 뒤 계정 메뉴의 「문제 보고」로 보내 주세요.";

  /** 머리에 그대로 써도 되는 이름 — 그 밖의 글자(한글 · 기호)는 MIME 인코딩한다 */
  private static final Pattern PLAIN = Pattern.compile("[A-Za-z0-9 ._-]+");

  private MailEnvelope() {}

  /**
   * 보낸이 머리. 이름이 비면 주소만.
   *
   * @param name 보내는 이 이름(설정 값 목록 S-94)
   * @param address 보내는 주소(설정 값 목록 S-41)
   */
  static String from(String name, String address) {
    String shown = name.strip();
    String target = address.strip();
    if (shown.isEmpty()) {
      return target;
    }
    if (shown.chars().anyMatch(Character::isISOControl)) {
      throw new IllegalArgumentException("보내는 이 이름(mlaa.mail.from-name)에 줄바꿈 · 제어 문자를 둘 수 없다");
    }
    String word =
        PLAIN.matcher(shown).matches()
            ? shown
            : "=?UTF-8?B?"
                + Base64.getEncoder().encodeToString(shown.getBytes(StandardCharsets.UTF_8))
                + "?=";
    return word + " <" + target + ">";
  }

  /** 본문 끝에 답장 안내를 붙인다 */
  static String body(String body) {
    return body.stripTrailing() + "\n\n" + NO_REPLY_NOTICE;
  }
}
