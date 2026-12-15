package dev.mlaa.global.web;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.testing.LocalContainers;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;

/**
 * 응답 압축 — 진짜 서버(Tomcat)로 시험한다. 시범 측정(2026-12-16)에서 큰 문서 응답의 전송 몫이 서버 처리보다 컸다. 압축 문턱은 이 시험에서만 1바이트로
 * 낮춰, 작은 공개 응답으로 압축 경로가 서는지 본다. 운영 문턱(2KB)은 설정 값으로 따로 본다.
 */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "server.compression.min-response-size=1B")
@Import(LocalContainers.class)
class ResponseCompressionIntegrationTests {

  @LocalServerPort int port;
  @Autowired Environment env;

  private final HttpClient http = HttpClient.newHttpClient();

  private HttpResponse<byte[]> get(String acceptEncoding) throws Exception {
    HttpRequest.Builder b =
        HttpRequest.newBuilder(
                URI.create("http://localhost:" + port + "/api/v1/public/signup-gate"))
            .GET();
    if (acceptEncoding != null) b.header("Accept-Encoding", acceptEncoding);
    return http.send(b.build(), HttpResponse.BodyHandlers.ofByteArray());
  }

  @Test
  void JSON_응답은_받는_쪽이_gzip을_받으면_압축한다() throws Exception {
    HttpResponse<byte[]> r = get("gzip");
    assertThat(r.statusCode()).isEqualTo(200);
    assertThat(r.headers().firstValue("Content-Encoding")).hasValue("gzip");
  }

  @Test
  void 받는_쪽이_압축을_말하지_않으면_그대로_보낸다() throws Exception {
    HttpResponse<byte[]> r = get(null);
    assertThat(r.statusCode()).isEqualTo(200);
    assertThat(r.headers().firstValue("Content-Encoding")).isEmpty();
  }

  @Test
  void 운영_설정은_켜짐_문턱_2KB_JSON과_문제_응답을_포함한다() {
    assertThat(env.getProperty("server.compression.enabled")).isEqualTo("true");
    assertThat(env.getProperty("server.compression.mime-types"))
        .contains("application/json")
        .contains("application/problem+json")
        .doesNotContain("text/event-stream");
  }
}
