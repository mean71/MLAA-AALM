package dev.mlaa.foundation.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 가입 인증번호의 서비스 전체 하루 상한 — 상한째까지 보내고, 넘으면 거부 · 사건 한 줄 · 가입 문 「초대만」, 그날 남은 시간에는 보내지 않고, 날이 바뀌면 다시
 * 보낸다. 닿아도 이미 있는 조직의 로그인 · 첫 접속 인증번호 · 조회는 그대로.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class SignupCodeDailyLimitIntegrationTests {

  private static final String REACHED = "인증번호 상한 닿음";
  private static final String RATE_LIMITED = "https://mlaa.dev/problems/rate_limited";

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

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private long reached() throws Exception {
    return count("select count(*) from mlaa.outside_event where kind = '" + REACHED + "'");
  }

  private ResultActions sendSignupCode(String email) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/auth/email-codes", "{\"purpose\":\"가입\",\"email\":\"" + email + "\"}"));
  }

  private void gateIs(String gate) throws Exception {
    mvc.perform(get("/api/v1/public/signup-gate"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.gate").value(gate));
  }

  @Test
  void 상한째까지_보내고_넘으면_거부하고_그날은_더_보내지_않는다() throws Exception {
    Seeds.dailyCodeLimit(postgres, 2);

    sendSignupCode("a@example.test").andExpect(status().isAccepted());
    sendSignupCode("b@example.test").andExpect(status().isAccepted());
    assertThat(outbox.messages()).hasSize(2);
    assertThat(reached()).isZero();
    gateIs("열림");

    sendSignupCode("c@example.test")
        .andExpect(status().isTooManyRequests())
        // 다시 할 수 있는 때(초) — 서비스 날짜가 바뀔 때까지
        .andExpect(header().exists("Retry-After"))
        .andExpect(jsonPath("$.type").value(RATE_LIMITED));

    assertThat(outbox.messages()).hasSize(2);
    assertThat(count("select count(*) from mlaa.email_code")).isEqualTo(2);
    assertThat(reached()).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '"
                    + REACHED
                    + "' and action_id = 'P-PREAUTH-CONTACT' and op_id is null"))
        .isEqualTo(1);
    // 넘은 요청은 되돌려져 셈이 상한에 머문다
    assertThat(count("select hits from mlaa.rate_counter" + " where bucket = '인증번호 보내기(서비스 하루)'"))
        .isEqualTo(2);
    gateIs("초대만");

    // 그날 남은 시간 — 초대 코드를 내도 보내지 않는다. 사건은 더 쌓이지 않는다
    Seeds.invitation(postgres, "invite-1");
    mvc.perform(
            flows.write(
                "/api/v1/auth/email-codes",
                "{\"purpose\":\"가입\",\"email\":\"d@example.test\",\"invitation_code\":\"invite-1\"}"))
        .andExpect(status().isTooManyRequests());
    assertThat(outbox.messages()).hasSize(2);
    assertThat(reached()).isEqualTo(1);
  }

  @Test
  void 날이_바뀌면_다시_보낸다() throws Exception {
    Seeds.dailyCodeLimit(postgres, 1);
    sendSignupCode("a@example.test").andExpect(status().isAccepted());
    sendSignupCode("b@example.test").andExpect(status().isTooManyRequests());
    gateIs("초대만");

    // 창이 지난 것을 흉내 — 오늘 쌓인 셈과 사건을 어제로 옮긴다
    Seeds.run(
        postgres,
        """
        update mlaa.outside_event set at = at - interval '1 day' where kind = '인증번호 상한 닿음';
        update mlaa.rate_counter set window_start = window_start - interval '1 day'
          where bucket = '인증번호 보내기(서비스 하루)';
        """);

    gateIs("열림");
    outbox.clear();
    sendSignupCode("c@example.test").andExpect(status().isAccepted());
    assertThat(outbox.messages()).hasSize(1);
  }

  @Test
  void 상한에_닿아도_이미_있는_조직의_로그인_첫_접속_인증번호_조회는_그대로다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "있던 조직");
    // 가입에 쓴 번호 하나가 이미 셈에 있다 — 상한을 그 수로 두면 다음 가입 번호부터 막힌다
    Seeds.dailyCodeLimit(postgres, 1);
    sendSignupCode("stranger@example.test").andExpect(status().isTooManyRequests());
    assertThat(reached()).isEqualTo(1);

    mvc.perform(get("/api/v1/me").cookie(owner)).andExpect(status().isOk());
    Cookie worker = flows.workSession(owner, "worker@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/me").cookie(worker)).andExpect(status().isOk());
    mvc.perform(get("/api/v1/org/accounts").cookie(owner)).andExpect(status().isOk());
    // 활성화 용도 번호는 상한에 세지 않는다
    assertThat(count("select hits from mlaa.rate_counter" + " where bucket = '인증번호 보내기(서비스 하루)'"))
        .isEqualTo(1);
  }

  @Test
  void 상한_값이_없으면_보내지_않고_잠시_뒤에_다시다() throws Exception {
    Seeds.run(postgres, "delete from mlaa.service_control_current where ctrl = '인증번호 하루 상한'");

    sendSignupCode("a@example.test")
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/temporarily_unavailable"));
    assertThat(outbox.messages()).isEmpty();
  }
}
