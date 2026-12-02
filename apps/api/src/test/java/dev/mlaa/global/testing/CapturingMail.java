package dev.mlaa.global.testing;

import dev.mlaa.global.common.MailPort;
import java.util.ArrayList;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** 시험에서 메일을 내보내지 않고 모아 둔다 — 시험이 보낸 메일(인증번호)을 읽는다. */
@TestConfiguration(proxyBeanMethods = false)
public class CapturingMail {

  /** 모아 둔 메일 */
  public static final class Outbox implements MailPort {

    private final List<Message> messages = new ArrayList<>();
    private @Nullable RuntimeException failure;

    @Override
    public synchronized void send(Message message) {
      if (failure != null) {
        throw failure;
      }
      messages.add(message);
    }

    /** 다음 보내기부터 이 실패를 던진다(실제 발송기가 보내지 못한 때를 흉내) — null이면 다시 모은다 */
    public synchronized void failWith(@Nullable RuntimeException failure) {
      this.failure = failure;
    }

    public synchronized List<Message> messages() {
      return List.copyOf(messages);
    }

    public synchronized void clear() {
      messages.clear();
      failure = null;
    }
  }

  @Bean
  @Primary
  Outbox outbox() {
    return new Outbox();
  }
}
