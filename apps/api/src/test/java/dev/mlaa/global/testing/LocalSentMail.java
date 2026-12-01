package dev.mlaa.global.testing;

import dev.mlaa.global.common.MailPort;
import jakarta.servlet.http.HttpServletRequest;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.RouterFunctions;
import org.springframework.web.servlet.function.ServerResponse;

/**
 * 로컬 실행 전용 — 로그 방식으로 「보낸」 메일을 최근 몇 통만 메모리에 두고 화면 개발 서버에 보여 준다.
 *
 * <p>시험 소스에만 있어 실행 jar에는 들어가지 않는다. 로컬 실행(LocalRunApplication)이 직접 싣고, 프로필 local과 메일 방식 log일 때만 켜진다.
 * 조회는 같은 PC(루프백)에서 온 요청만 받는다. 메일을 보내는 동작과 기존 로그 한 줄은 그대로 두고 한 통을 더 적을 뿐이다. 저장하지 않으므로 서버가 꺼지면 사라진다.
 */
@TestConfiguration(proxyBeanMethods = false)
@Profile("local")
@ConditionalOnProperty(name = "mlaa.mail.mode", havingValue = "log")
public class LocalSentMail {

  /** 조회 경로 — 제품 연산이 아니라 계약에 없다 */
  public static final String PATH = "/api/dev/mails";

  /** 메모리에 두는 최대 통수 — 넘치면 오래된 것부터 버린다 */
  public static final int CAPACITY = 50;

  /** 적어 둔 한 통 */
  public record Sent(Instant sentAt, String to, String subject, String body) {}

  /** 조회 응답 */
  public record Page(int capacity, List<Sent> mails) {}

  /** 최근 메일 상자 */
  public static final class Box {

    private final Deque<Sent> mails = new ArrayDeque<>();

    synchronized void add(MailPort.Message message) {
      mails.addFirst(new Sent(Instant.now(), message.to(), message.subject(), message.body()));
      while (mails.size() > CAPACITY) {
        mails.removeLast();
      }
    }

    /** 새것부터. 받는 주소 부분 일치(대소문자 무시) — 비면 모두 */
    public synchronized List<Sent> list(String to) {
      String needle = to == null ? "" : to.strip().toLowerCase(Locale.ROOT);
      return mails.stream()
          .filter(mail -> mail.to().toLowerCase(Locale.ROOT).contains(needle))
          .toList();
    }
  }

  @Bean
  Box localSentMailBox() {
    return new Box();
  }

  /** 메일 보내기 부품을 감싼다 — 보낸 뒤 상자에 한 통 더 적는다(시험의 모아 두기 상자는 건드리지 않음) */
  @Bean
  static BeanPostProcessor localSentMailRecorder(ObjectProvider<Box> box) {
    return new BeanPostProcessor() {
      @Override
      public Object postProcessAfterInitialization(Object bean, String beanName) {
        if (bean instanceof MailPort port && !(bean instanceof CapturingMail.Outbox)) {
          return (MailPort)
              message -> {
                port.send(message);
                box.getObject().add(message);
              };
        }
        return bean;
      }
    };
  }

  @Bean
  RouterFunction<ServerResponse> localSentMailRoute(Box box) {
    return RouterFunctions.route()
        .GET(
            PATH,
            request ->
                ServerResponse.ok()
                    .body(new Page(CAPACITY, box.list(request.param("to").orElse("")))))
        .build();
  }

  /** 이 경로만 맡는 보안 줄 — 로그인 없이 열되 같은 PC에서 온 요청만 받는다 */
  @Bean
  @Order(Ordered.HIGHEST_PRECEDENCE)
  SecurityFilterChain localSentMailSecurity(HttpSecurity http) throws Exception {
    http.securityMatcher(PATH)
        .authorizeHttpRequests(requests ->
            requests
                .anyRequest()
                .access((authentication, context) ->
                    new AuthorizationDecision(fromLoopback(context.getRequest()))))
        .sessionManagement(
            sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS));
    return http.build();
  }

  static boolean fromLoopback(HttpServletRequest request) {
    try {
      return InetAddress.getByName(request.getRemoteAddr()).isLoopbackAddress();
    } catch (UnknownHostException e) {
      return false;
    }
  }
}
