package dev.mlaa.foundation.account;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 출발지는 신뢰한 앞단이 넣은 값에서만 읽는다 — 진짜 서버(Tomcat)로 시험한다. 앞단 nginx는 X-Forwarded-For를 연결한 사람 주소 하나로 덮어쓴다고
 * 가정하고(서버 첫 준비 스크립트), 서버는 믿을 앞단 목록(설정 값 목록 S-89) 안에서 온 요청의 머리만 받아들인다.
 */
class SignupSourceHeaderIntegrationTests {

  abstract static class Base {
    @LocalServerPort int port;
    @Autowired PostgreSQLContainer postgres;

    private final HttpClient http = HttpClient.newHttpClient();
    private String csrf;

    @BeforeEach
    void seed() throws Exception {
      Seeds.reset(postgres);
      Seeds.signupBase(postgres);
      Seeds.gate(postgres, "열림");
      HttpResponse<String> first =
          http.send(
              HttpRequest.newBuilder(
                      URI.create("http://localhost:" + port + "/api/v1/public/signup-gate"))
                  .GET()
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      csrf =
          first.headers().allValues("Set-Cookie").stream()
              .filter(c -> c.startsWith("XSRF-TOKEN="))
              .map(c -> c.substring("XSRF-TOKEN=".length(), c.indexOf(';')))
              .findFirst()
              .orElseThrow();
    }

    /** 가입 인증번호 보내기 — 응답 상태를 돌려준다. forwardedFor는 요청이 달고 온 X-Forwarded-For 머리 */
    int send(String email, String forwardedFor) throws Exception {
      HttpRequest.Builder request =
          HttpRequest.newBuilder(
                  URI.create("http://localhost:" + port + "/api/v1/auth/email-codes"))
              .header("Content-Type", "application/json")
              .header("Idempotency-Key", UUID.randomUUID().toString())
              .header("Cookie", "XSRF-TOKEN=" + csrf)
              .header("X-XSRF-TOKEN", csrf)
              .header("X-Forwarded-For", forwardedFor)
              .POST(
                  HttpRequest.BodyPublishers.ofString(
                      "{\"purpose\":\"가입\",\"email\":\"" + email + "\"}"));
      return http.send(request.build(), HttpResponse.BodyHandlers.ofString()).statusCode();
    }
  }

  /** 믿을 앞단 목록 안(같은 서버의 nginx)에서 온 요청 — 머리의 연결한 사람 주소로 센다. 앞에 꾸민 값은 버린다 */
  @Nested
  @SpringBootTest(
      webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
      properties = {
        "server.forward-headers-strategy=native",
        "mlaa.signup-code.sends-per-source=3"
      })
  @Import({LocalContainers.class, CapturingMail.class})
  class 믿는_앞단_뒤 extends Base {
    @Test
    void 꾸민_앞_값을_붙여도_같은_연결_주소는_같은_출발지로_센다() throws Exception {
      assertThat(send("a1@example.test", "198.51.100.7")).isEqualTo(202);
      assertThat(send("a2@example.test", "198.51.100.7")).isEqualTo(202);
      assertThat(send("a3@example.test", "198.51.100.7")).isEqualTo(202);
      // 보내는 쪽이 맨 앞에 적은 값은 버린다 — 연결한 사람 주소는 그대로 같은 출발지
      assertThat(send("a4@example.test", "9.9.9.9, 198.51.100.7")).isEqualTo(429);
      assertThat(send("a5@example.test", "8.8.8.8, 198.51.100.7")).isEqualTo(429);
      // 다른 연결 주소는 따로 센다
      assertThat(send("b1@example.test", "198.51.100.8")).isEqualTo(202);
    }
  }

  /** 믿을 앞단 목록 밖에서 온 요청 — 머리를 무시하고 연결한 쪽 주소로만 센다 */
  @Nested
  @SpringBootTest(
      webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
      properties = {
        "server.forward-headers-strategy=native",
        "server.tomcat.remoteip.internal-proxies=192\\.0\\.2\\.1",
        "mlaa.signup-code.sends-per-source=3"
      })
  @Import({LocalContainers.class, CapturingMail.class})
  class 믿지_않는_곳에서_온_요청 extends Base {
    @Test
    void 머리를_바꿔_보내도_출발지가_바뀌지_않는다() throws Exception {
      assertThat(send("c1@example.test", "203.0.113.1")).isEqualTo(202);
      assertThat(send("c2@example.test", "203.0.113.2")).isEqualTo(202);
      assertThat(send("c3@example.test", "203.0.113.3")).isEqualTo(202);
      assertThat(send("c4@example.test", "203.0.113.4")).isEqualTo(429);
    }
  }
}
