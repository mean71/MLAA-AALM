package dev.mlaa.admin.operator;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 공개 페이지의 운영 고지 값(서버 설정 — 로그인 없이 읽음)과 서비스 관리자 세션 길이(조직 계정보다 짧음).
 *
 * <p>시험마다 DB를 비우고 설치 명령으로 첫 서비스 관리자를 만든 뒤 링크로 첫 접속을 마쳐 로그인한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@TestPropertySource(
    properties = {"mlaa.test.context=service-notice", "mlaa.notice.contact-email=ask@example.test"})
class ServiceNoticeAndOpsSessionIntegrationTests {

  private static final Pattern LINK = Pattern.compile("/activate#(\\S+)");

  @Autowired OperatorBootstrapService bootstrap;
  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;

  @BeforeEach
  void serviceAdmin() throws Exception {
    Seeds.reset(postgres);
    outbox.clear();
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    bootstrap.run(new BootstrapRequest("MLAA 운영", "운영 담당", "ops@example.test", false));
    String body =
        outbox.messages().stream()
            .filter(m -> m.body().contains("/activate#"))
            .reduce((a, b) -> b)
            .orElseThrow()
            .body();
    Matcher matcher = LINK.matcher(body);
    assertThat(matcher.find()).isTrue();
    String code = matcher.group(1);
    flows.verifyEmailForActivation(code);
    admin = flows.login(flows.registerPasskey(code));
  }

  @Test
  void 공개_운영_고지_값은_설정에서_로그인_없이_읽는다() throws Exception {
    mvc.perform(get("/api/v1/public/service-notice"))
        .andExpect(responseSchema("/api/v1/public/service-notice"))
        .andExpect(jsonPath("$.operator").value("MLAA 운영자(개인 — 사업자 등록 없음)"))
        .andExpect(jsonPath("$.contact_email").value("ask@example.test"))
        .andExpect(jsonPath("$.scope").exists())
        .andExpect(jsonPath("$.period").exists());
  }

  @Test
  void 서비스_관리자_세션은_조직_계정보다_짧다() throws Exception {
    // 설정 기본값: 서비스 관리자 2시간 · 쉼 15분 / 조직 계정은 조직 정책(12시간 · 30분)
    assertThat(admin.getMaxAge()).isEqualTo(2 * 60 * 60);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    Cookie owner = flows.ownerSession("owner@example.test", "고객 조직");
    assertThat(owner.getMaxAge()).isEqualTo(12 * 60 * 60);

    // 쉼 만료 — 마지막으로 쓴 때를 16분 전으로 돌리면 서비스 관리자 세션은 끝나고 조직 세션은 남는다
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        update mlaa.login_session set last = clock_timestamp() - interval '16 minutes',
                                      start = clock_timestamp() - interval '16 minutes';
        """);
    mvc.perform(get("/api/v1/ops/service-controls").cookie(admin))
        .andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/me").cookie(owner)).andExpect(status().isOk());
  }
}
