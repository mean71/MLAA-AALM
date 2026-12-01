package dev.mlaa.global.config;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.common.MailPort;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

/** 메일 보내는 방식(설정 값 목록 S-40) 하나로 발송기가 하나만 뜬다. SES 클라이언트를 만들기만 하고 부르지 않는다. */
class MailSenderSelectionTests {

  @Configuration(proxyBeanMethods = false)
  @EnableConfigurationProperties({MailProperties.class, AwsProperties.class})
  static class Properties {}

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner()
          .withUserConfiguration(Properties.class, LoggingMailSender.class, SesMailSender.class)
          .withPropertyValues(
              "mlaa.mail.from-address=no-reply@example.test",
              "mlaa.aws.region=ap-northeast-2",
              "mlaa.aws.credentials-mode=default-chain");

  @Test
  void 방식_log이면_로그_발송기만_뜬다() {
    runner
        .withPropertyValues("mlaa.mail.mode=log")
        .run(context -> {
          assertThat(context).hasSingleBean(MailPort.class);
          assertThat(context).hasSingleBean(LoggingMailSender.class);
        });
  }

  @Test
  void 방식_ses이면_SES_발송기만_뜬다() {
    runner
        .withPropertyValues("mlaa.mail.mode=ses")
        .run(context -> {
          assertThat(context).hasSingleBean(MailPort.class);
          assertThat(context).hasSingleBean(SesMailSender.class);
        });
  }

  @Test
  void 그_밖의_방식이면_발송기가_없다() {
    runner
        .withPropertyValues("mlaa.mail.mode=smtp")
        .run(context -> assertThat(context).doesNotHaveBean(MailPort.class));
  }
}
