package dev.mlaa.foundation.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.OpenApiResponses;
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
import tools.jackson.databind.JsonNode;

/**
 * 내 표시 이름 고치기(CMD-0019-55) — 본인만, 구성원 버전이 맞을 때만 고치고 버전이 하나 오른다. 낡은 버전은 409, 빈 이름은 422, 같은 요청 번호로 다시
 * 오면 처음 결과, 로그인하지 않으면 401. 고친 이름은 내 정보 조회에 바로 보이고 감사 기록에 남는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class MyProfileIntegrationTests {

  private static final String ME = "/api/v1/me";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;

  @BeforeEach
  void owner() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    outbox.clear();
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "내 정보 시험 조직");
  }

  private JsonNode me() throws Exception {
    return flows.body(
        mvc.perform(get(ME).cookie(owner))
            .andExpect(status().isOk())
            .andExpect(OpenApiResponses.responseSchema("get", ME, 200)));
  }

  private MockHttpServletRequestBuilder rename(String key, String body, boolean signedIn) {
    MockHttpServletRequestBuilder request =
        patch(ME)
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
    return signedIn ? request.cookie(owner) : request;
  }

  private ResultActions rename(String name, int version) throws Exception {
    return mvc.perform(
        rename(
            UUID.randomUUID().toString(),
            "{\"member_name\":\"%s\",\"mem_ver\":%d}".formatted(name, version),
            true));
  }

  @Test
  void 본인이_표시_이름을_고치면_버전이_오르고_바로_보인다() throws Exception {
    JsonNode before = me();
    int version = before.path("mem_ver").asInt();
    assertThat(version).isGreaterThanOrEqualTo(1);

    JsonNode result =
        flows.body(
            rename("  새 이름  ", version)
                .andExpect(status().isOk())
                .andExpect(OpenApiResponses.responseSchema("patch", ME, 200)));
    assertThat(result.path("member_name").asString()).isEqualTo("새 이름");
    assertThat(result.path("mem_ver").asInt()).isEqualTo(version + 1);
    assertThat(result.path("mem_id").asString()).isEqualTo(before.path("mem_id").asString());

    JsonNode after = me();
    assertThat(after.path("member_name").asString()).isEqualTo("새 이름");
    assertThat(after.path("mem_ver").asInt()).isEqualTo(version + 1);
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.member where name = '새 이름'"))
        .isEqualTo(1);
  }

  @Test
  void 낡은_구성원_버전이면_409로_고치지_않는다() throws Exception {
    int version = me().path("mem_ver").asInt();
    rename("첫 이름", version).andExpect(status().isOk());
    rename("낡은 버전 이름", version).andExpect(status().isConflict());
    assertThat(me().path("member_name").asString()).isEqualTo("첫 이름");
  }

  @Test
  void 빈_이름과_너무_긴_이름은_422다() throws Exception {
    int version = me().path("mem_ver").asInt();
    rename("   ", version).andExpect(status().isUnprocessableContent());
    rename("가".repeat(201), version).andExpect(status().isUnprocessableContent());
    assertThat(me().path("mem_ver").asInt()).isEqualTo(version);
  }

  @Test
  void 같은_요청_번호로_다시_오면_처음_결과를_돌려주고_한_번만_고친다() throws Exception {
    int version = me().path("mem_ver").asInt();
    String key = UUID.randomUUID().toString();
    String body = "{\"member_name\":\"한 번만\",\"mem_ver\":%d}".formatted(version);
    JsonNode first = flows.body(mvc.perform(rename(key, body, true)).andExpect(status().isOk()));
    JsonNode again = flows.body(mvc.perform(rename(key, body, true)).andExpect(status().isOk()));
    assertThat(again).isEqualTo(first);
    assertThat(me().path("mem_ver").asInt()).isEqualTo(version + 1);
  }

  @Test
  void 로그인하지_않으면_401이다() throws Exception {
    mvc.perform(
            rename(UUID.randomUUID().toString(), "{\"member_name\":\"남\",\"mem_ver\":1}", false))
        .andExpect(status().isUnauthorized());
  }
}
