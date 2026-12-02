package dev.mlaa.foundation.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 새 DB + 변경 파일만으로 가입이 되는가 — 시험 소스의 씨앗(Seeds)을 하나도 부르지 않는다.
 *
 * <p>서버가 시동 때 넣은 기준 자료(행위 목록 · 제품 기본 역할 · 고지 문서 첫 판 · 가입 문 닫힘 · 하루 가입 상한)와 DB 환경 표지만으로: 기본값에서는 가입이
 * 닫혀 있고, 로컬의 가입 문 열기 SQL(infra/local/open-signup.sql)을 돌리면 인증번호 → 조직 · 소유자 → 패스키 등록 → 로그인까지 된다. 다른
 * 시험과 컨테이너를 나누지 않도록 시험 문맥을 따로 둔다(새 DB).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@TestPropertySource(properties = "mlaa.test.context=fresh-database-signup")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class FreshDatabaseSignupIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows() {
    return new PasskeyFlows(
        mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  @Test
  @Order(1)
  void 새_DB의_기본값에서는_가입_문이_닫혀_인증번호도_가지_않는다() throws Exception {
    assertThat(count("select count(*) from mlaa.env_marker where env = 'local'")).isEqualTo(1);
    // 로컬 프로필은 하루 가입 상한의 제품 기본값(20)을 로컬에서만 200으로 둔다(사건 한 줄과 함께)
    assertThat(
            count(
                "select count(*) from mlaa.service_control_current c join mlaa.outside_event e"
                    + " on e.id = c.changed_event_id where c.ctrl = '하루 가입 상한'"
                    + " and c.ctrl_value = '200' and e.reason = '로컬 기본값'"))
        .isEqualTo(1);
    // 인증번호 하루 상한도 같은 방식으로 로컬에서만 1000(제품 기본값 100)
    assertThat(
            count(
                "select count(*) from mlaa.service_control_current c join mlaa.outside_event e"
                    + " on e.id = c.changed_event_id where c.ctrl = '인증번호 하루 상한'"
                    + " and c.ctrl_value = '1000' and e.reason = '로컬 기본값'"))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/public/signup-gate"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.gate").value("닫힘"));
    mvc.perform(get("/api/v1/public/legal-documents").param("kind", "이용약관"))
        .andExpect(status().isOk());
    outbox.clear();

    mvc.perform(
            flows()
                .write(
                    "/api/v1/auth/email-codes",
                    "{\"purpose\":\"가입\",\"email\":\"a@example.test\"}"))
        .andExpect(status().isAccepted());

    assertThat(outbox.messages()).isEmpty();
    assertThat(count("select count(*) from mlaa.email_code")).isZero();
  }

  @Test
  @Order(2)
  void 로컬의_가입_문_열기_뒤에는_가입부터_로그인까지_된다() throws Exception {
    Seeds.run(
        postgres,
        Files.readString(
            Path.of("../../infra/local/open-signup.sql").toAbsolutePath().normalize(),
            StandardCharsets.UTF_8));
    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("열림"));
    PasskeyFlows flows = flows();

    JsonNode signedUp = flows.signup("owner@example.test", "새 DB 조직");
    Cookie session =
        flows.login(flows.registerPasskey(signedUp.path("registration_code").asString()));

    mvc.perform(get("/api/v1/me").cookie(session)).andExpect(status().isOk());
    assertThat(count("select count(*) from mlaa.organization where kind = '고객 조직'")).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.role_grant g join mlaa.access_role_version v"
                    + " on v.role_id = g.role_id and v.ver = g.role_ver"
                    + " where v.name = '소유자' and g.subject_kind = '소유자'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.consent_record where ldv_ver = 1"
                    + " and ldv_kind in ('이용약관', '개인정보 처리방침')"))
        .isEqualTo(2);
  }
}
