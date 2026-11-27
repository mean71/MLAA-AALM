package dev.mlaa.global.testing;

import dev.mlaa.global.common.MailPort;
import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** 시험에서 메일을 내보내지 않고 모아 둔다 — 시험이 보낸 메일(인증번호)을 읽는다. */
@TestConfiguration(proxyBeanMethods = false)
public class CapturingMail {

  /** 모아 둔 메일 */
  public static final class Outbox implements MailPort {

    private final List<Message> messages = new ArrayList<>();

    @Override
    public synchronized void send(Message message) {
      messages.add(message);
    }

    public synchronized List<Message> messages() {
      return List.copyOf(messages);
    }

    public synchronized void clear() {
      messages.clear();
    }
  }

  @Bean
  @Primary
  Outbox outbox() {
    return new Outbox();
  }
}
