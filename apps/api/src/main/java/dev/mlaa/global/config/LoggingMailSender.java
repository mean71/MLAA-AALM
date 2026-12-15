package dev.mlaa.global.config;

import dev.mlaa.global.common.MailPort;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** 메일을 보내지 않고 로그에만 남긴다(방식 log — 로컬 개발). 본문을 남기므로 배포 환경에서는 쓰지 않는다. */
@Component
@ConditionalOnProperty(name = "mlaa.mail.mode", havingValue = "log")
class LoggingMailSender implements MailPort {

  private static final Logger log = LoggerFactory.getLogger(LoggingMailSender.class);

  private final String from;

  LoggingMailSender(MailProperties mail) {
    this.from = MailEnvelope.from(mail.fromName(), mail.fromAddress());
  }

  @Override
  public void send(Message message) {
    log.info(
        "메일(보내지 않음) 보낸이={} 받는 주소={} 제목={} 본문={}",
        from,
        message.to(),
        message.subject(),
        MailEnvelope.body(message.body()));
  }
}
