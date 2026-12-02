package dev.mlaa.global.common;

import dev.mlaa.global.config.HttpProperties;
import org.springframework.stereotype.Component;

/** 사람에게 보내는 링크를 만드는 곳 하나 — 화면의 공개 주소는 환경 설정에서 읽는다. */
@Component
public class PublicLinks {

  private final String base;

  PublicLinks(HttpProperties properties) {
    String url = properties.publicBaseUrl().toString();
    this.base = url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
  }

  /** 첫 접속 화면의 링크 — 코드는 주소의 # 뒤에 둔다(서버 로그 · 참조 머리에 남지 않게) */
  public String activation(String activationCode) {
    return base + "/activate#" + activationCode;
  }

  /** 가입 화면의 초대 링크 — 코드는 주소의 # 뒤에 둔다(서버 로그 · 참조 머리에 남지 않게) */
  public String signupInvitation(String invitationCode) {
    return base + "/signup#" + invitationCode;
  }
}
