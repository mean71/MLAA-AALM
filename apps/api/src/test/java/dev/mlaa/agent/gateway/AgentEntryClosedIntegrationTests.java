package dev.mlaa.agent.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 입구를 켜지 않은 기본 설정 — 발견 · 인가 · 동의 · 토큰 · 철회 · 도구 호출이 모두 없는 경로와 같은 404이고, 닫힌 동안 요청 줄 · 기록이 생기지 않으며,
 * 사람 쪽 연결 목록은 그대로 열린다.
 */
@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@Import({LocalContainers.class, CapturingMail.class})
class AgentEntryClosedIntegrationTests {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final String CLIENT = "0199a5c0-0000-7000-8000-000000000001";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired dev.mlaa.global.config.AuthProperties auth;
  @Autowired dev.mlaa.global.config.SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"첫 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  @Test
  void 발견_메타데이터_둘은_광고하지_않는다() throws Exception {
    closed(get("/.well-known/oauth-authorization-server"));
    closed(get("/.well-known/oauth-protected-resource/api/mcp/p/" + project));
    closed(get("/.well-known/oauth-protected-resource/api/mcp/p/" + UUID.randomUUID()));
  }

  @Test
  void 인가_서버_끝점은_모두_없는_경로다() throws Exception {
    long audits = count("select count(*) from mlaa.audit_log");
    closed(
        get("/api/oauth2/authorize")
            .queryParam("response_type", "code")
            .queryParam("client_id", CLIENT)
            .queryParam("redirect_uri", "http://127.0.0.1:51234/callback")
            .queryParam("code_challenge", "x".repeat(43))
            .queryParam("code_challenge_method", "S256")
            .queryParam("resource", "https://example.test/api/mcp/p/" + project));
    closed(get("/api/oauth2/consent").queryParam("request", "anything").cookie(admin));
    // 위조 방지 값이 없어도 403이 아니라 404 — 닫힘이 먼저 끝낸다
    closed(form("/api/oauth2/consent").param("request", "anything").cookie(admin));
    closed(
        form("/api/oauth2/token")
            .param("grant_type", "refresh_token")
            .param("client_id", CLIENT)
            .param("refresh_token", "anything"));
    closed(form("/api/oauth2/revoke").param("client_id", CLIENT).param("token", "anything"));
    assertThat(count("select count(*) from mlaa.agent_authorization_request")).isZero();
    assertThat(count("select count(*) from mlaa.audit_log")).isEqualTo(audits);
  }

  @Test
  void 도구_호출_입구도_없는_경로다() throws Exception {
    long logs = count("select count(*) from mlaa.agent_access_log");
    closed(
        post("/api/mcp/p/" + project)
            .contentType(MediaType.APPLICATION_JSON)
            .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM)
            .content("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\",\"params\":{}}"));
    closed(
        post("/api/mcp/p/" + project)
            .header("Authorization", "Bearer anything")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{}"));
    closed(get("/api/mcp/p/" + project));
    assertThat(count("select count(*) from mlaa.agent_access_log")).isEqualTo(logs);
  }

  @Test
  void 사람_쪽_연결_목록은_닫혀도_열린다() throws Exception {
    MockHttpServletResponse page =
        mvc.perform(get("/api/v1/projects/" + project + "/agent-connections").cookie(admin))
            .andReturn()
            .getResponse();
    assertThat(page.getStatus()).isEqualTo(200);
    JsonNode body = JSON.readTree(page.getContentAsString(StandardCharsets.UTF_8));
    assertThat(body.path("items").size()).isZero();
  }

  // ------------------------------------------------------------------ 도우미

  private void closed(MockHttpServletRequestBuilder request) throws Exception {
    MockHttpServletResponse response = mvc.perform(request).andReturn().getResponse();
    assertThat(response.getStatus()).isEqualTo(404);
    assertThat(response.getContentType()).startsWith("application/problem+json");
    assertThat(response.getHeader("Cache-Control")).contains("no-store");
    assertThat(response.getHeader("WWW-Authenticate")).isNull();
    JsonNode body = JSON.readTree(response.getContentAsString(StandardCharsets.UTF_8));
    assertThat(body.path("status").asInt()).isEqualTo(404);
  }

  private static MockHttpServletRequestBuilder form(String path) {
    return post(path).contentType(MediaType.APPLICATION_FORM_URLENCODED);
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }
}
