package dev.mlaa.foundation.account.service;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.common.MailPort;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** 인증번호 메일의 본문 — 번호 · 넣는 곳 · 쓸 수 있는 시간과, 요청하지 않은 사람에게 하는 말이 늘 있는지. */
class SignupEmailCodeMailTests {

  @ParameterizedTest
  @CsvSource({"MLAA 가입 인증번호,가입 화면", "MLAA 첫 접속 인증번호,첫 접속 화면"})
  @DisplayName("[0013 10-1-c] 인증번호 메일에는 번호 · 넣는 곳 · 시간과 요청하지 않았다면 무시하라는 줄이 있다")
  void 인증번호_메일에_요청하지_않았다면_무시하라는_줄이_있다(String subject, String where) {
    MailPort.Message mail =
        SignupEmailCodeService.codeMail("someone@example.test", subject, "123456", where);

    assertThat(mail.to()).isEqualTo("someone@example.test");
    assertThat(mail.subject()).isEqualTo(subject);
    assertThat(mail.body())
        .startsWith("인증번호는 123456 입니다. 10분 안에 " + where + "에 넣어 주세요.")
        .endsWith("\n\n" + SignupEmailCodeService.NOT_REQUESTED_NOTICE);
    assertThat(SignupEmailCodeService.NOT_REQUESTED_NOTICE).startsWith("요청하지 않았다면 이 메일을 무시하세요");
  }
}
