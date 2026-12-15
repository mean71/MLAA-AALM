package dev.mlaa.foundation.account;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 계정이 생긴 뒤 첫 접속 인증번호 다시 받기 — 출발지가 아니라 계정별로 센다. 같은 장소의 여러 구성원이 서로의 몫을 쓰지 않고, 한 계정은 출발지를 바꿔도 한도를 피하지
 * 못한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class SignupActivationLimitIntegrationTests {

  /** 계정별 시간당 한도의 기본값(설정 값 목록 S-88) */
  private static final int PER_ACCOUNT = 10;

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    outbox.clear();
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
  }

  private String issueActivationCode(Cookie owner, String email) throws Exception {
    String member =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/members",
                            "{\"name\":\"김업무\",\"email\":\"" + email + "\"}",
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String account =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/accounts",
                            "{\"role_grants\":[{\"role_id\":\""
                                + Seeds.MEMBER_ROLE
                                + "\",\"scope_kind\":\"조직\"}]}",
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/accounts/" + account + "/link",
                        "{\"member_id\":\"" + member + "\"}",
                        owner))
                .andExpect(status().isCreated()))
        .path("activation_code")
        .asString();
  }

  private ResultActions resend(String activationCode, String sourceAddress) throws Exception {
    MockHttpServletRequestBuilder request =
        post("/api/v1/auth/email-codes")
            .with(csrf())
            .with(r -> {
              r.setRemoteAddr(sourceAddress);
              return r;
            })
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"purpose\":\"활성화\",\"activation_code\":\"" + activationCode + "\"}");
    return mvc.perform(request);
  }

  @Test
  void 계정이_생긴_뒤_다시_받기는_계정별로_세고_출발지를_바꿔도_피하지_못한다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    String first = issueActivationCode(owner, "first@example.test");
    String second = issueActivationCode(owner, "second@example.test");

    for (int i = 0; i < PER_ACCOUNT; i++) {
      resend(first, "198.51.100." + (i + 1)).andExpect(status().isAccepted());
    }
    // 같은 계정은 출발지를 바꿔도 막힌다
    resend(first, "198.51.100.200")
        .andExpect(status().isTooManyRequests())
        .andExpect(header().exists("Retry-After"))
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/rate_limited"));
    // 같은 출발지의 다른 계정은 자기 몫을 그대로 쓴다
    resend(second, "198.51.100.1").andExpect(status().isAccepted());
  }

  @Test
  void 가리키는_계정이_없는_활성화_코드는_출발지_한도로_센다() throws Exception {
    // 계정이 없는 코드는 출발지 한도(기본 100)를 쓴다 — 백 번까지는 같은 답, 백한 번째는 막힌다
    for (int i = 0; i < 100; i++) {
      resend("no-such-code-" + i, "192.0.2.50").andExpect(status().isAccepted());
    }
    resend("no-such-code-last", "192.0.2.50").andExpect(status().isTooManyRequests());
  }
}
