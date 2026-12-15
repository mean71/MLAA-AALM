package dev.mlaa.agent.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.foundation.auth.config.AgentOAuthProperties;
import dev.mlaa.global.common.LogFields;
import dev.mlaa.global.port.AgentSecurityPort;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.LogLines;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 에이전트 연결의 인가 — 발견 · 인가 · 동의 · 토큰 · 도구 호출 · 철회를 HTTP로 따라가며, 막아야 할 길(대상 · 수명 · 회수 · 동의 위조 · 돌아갈 주소 ·
 * 조직 경계)이 닫혀 있는지 본다. 입구를 켠 문맥 하나를 함께 쓴다.
 */
@SpringBootTest(properties = "mlaa.agent.mcp.enabled=true")
// 실패해도 요청 · 응답을 찍지 않는다 — 코드 · 토큰이 시험 출력에 남지 않게
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@Import({LocalContainers.class, CapturingMail.class})
@ExtendWith(OutputCaptureExtension.class)
class AgentAuthorizationIntegrationTests {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final String CLIENT = "0199a5c0-0000-7000-8000-000000000001";
  private static final String REDIRECT = "http://127.0.0.1:51234/callback";
  private static final String VERIFIER = "verifier-0123456789-0123456789-0123456789-0123";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired dev.mlaa.global.config.AuthProperties auth;
  @Autowired dev.mlaa.global.config.SessionProperties sessionProperties;
  @Autowired AgentOAuthProperties oauth;
  // 입구를 시험 중에 닫았다 여는 데만 쓴다 — 그 밖에는 실제 값(열림) 그대로
  @MockitoSpyBean AgentSecurityPort agents;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie member;
  private Cookie foreigner;
  private String project;
  private String otherProject;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    member = flows.workSession(owner, "member@example.test", Seeds.ORG_ADMIN_ROLE);
    Cookie otherOwner = flows.ownerSession("other@example.test", "다른 조직");
    foreigner = flows.workSession(otherOwner, "foreign@example.test", Seeds.ORG_ADMIN_ROLE);
    project = newProject("첫 프로젝트", admin);
    otherProject = newProject("둘째 프로젝트", admin);
    flows.grantProjectRole(admin, member, Seeds.PROJECT_ADMIN_ROLE, project);
  }

  // ------------------------------------------------------------------ 한 바퀴

  @Test
  void 발견에서_도구_호출까지_가고_토큰은_그_프로젝트의_입구에서만_쓰인다(CapturedOutput output) throws Exception {
    JsonNode server =
        body(mvc.perform(get("/.well-known/oauth-authorization-server")).andReturn().getResponse());
    assertThat(server.path("issuer").asString()).isEqualTo(oauth.issuer());
    assertThat(server.path("code_challenge_methods_supported").toString()).isEqualTo("[\"S256\"]");
    assertThat(server.path("token_endpoint_auth_methods_supported").toString())
        .isEqualTo("[\"none\"]");
    assertThat(server.has("registration_endpoint")).isFalse();
    assertThat(server.has("jwks_uri")).isFalse();

    // 보호 자원 메타데이터는 없는 프로젝트에도 같은 모양
    String known = "/.well-known/oauth-protected-resource/api/mcp/p/" + project;
    String unknown = "/.well-known/oauth-protected-resource/api/mcp/p/" + UUID.randomUUID();
    JsonNode one = body(mvc.perform(get(known)).andReturn().getResponse());
    JsonNode none = body(mvc.perform(get(unknown)).andReturn().getResponse());
    assertThat(one.propertyNames()).containsExactlyElementsOf(none.propertyNames());
    assertThat(one.path("resource").asString()).isEqualTo(resource(project));

    MockHttpServletResponse unauthorized = mcp(project, null, "tools/list", Map.of());
    assertThat(unauthorized.getStatus()).isEqualTo(401);
    assertThat(unauthorized.getHeader("WWW-Authenticate")).contains("resource_metadata=");
    assertThat(unauthorized.getHeader("Cache-Control")).contains("no-store");

    MockHttpServletResponse authorize = authorize(request(project));
    assertThat(authorize.getStatus()).isEqualTo(302);
    assertThat(authorize.getHeader("Content-Security-Policy")).contains("frame-ancestors 'none'");
    assertThat(authorize.getHeader("Cache-Control")).contains("no-store");
    String handle = query(authorize.getRedirectedUrl()).get("request");
    assertThat(authorize.getRedirectedUrl()).startsWith(oauth.issuer() + "/agent-consent?request=");

    JsonNode shown = body(consentView(handle, admin));
    assertThat(shown.path("clientName").asString()).isEqualTo("코딩 에이전트");
    assertThat(shown.path("projectName").asString()).isEqualTo("첫 프로젝트");

    Map<String, String> back = query(redirectTo(approve(handle, admin, project, true)));
    assertThat(back).containsEntry("state", "st-1").containsEntry("iss", oauth.issuer());
    JsonNode tokens = body(token(codeGrant(back.get("code"))));
    String access = tokens.path("access_token").asString();
    String refresh = tokens.path("refresh_token").asString();
    assertThat(access).doesNotContain(".");
    assertThat(tokens.path("token_type").asString()).isEqualToIgnoringCase("Bearer");
    assertThat(tokens.path("expires_in").asInt()).isBetween(890, 900);
    assertThat(tokens.path("scope").asString()).contains("mcp:write");

    MockHttpServletResponse called =
        mcp(
            project,
            access,
            "tools/call",
            Map.of("name", "project_members", "arguments", Map.of()));
    assertThat(called.getStatus()).isEqualTo(200);
    assertThat(called.getContentAsString(StandardCharsets.UTF_8))
        .contains("member_id")
        .doesNotContain("\"isError\":true");
    assertThat(count("select count(*) from mlaa.agent_access_log where result = '허용'"))
        .isPositive();
    // 에이전트가 부른 요청 한 줄 로그에는 연결 ID가 실린다 — 접근 기록의 연결 칸과 같은 값이라 둘을 잇는다. 사람의 줄에는 없다
    String connection =
        text("select distinct conn_id::text from mlaa.agent_access_log where result = '허용'");
    List<JsonNode> accessLines = LogLines.accessLines(output.getAll());
    assertThat(accessLines)
        .filteredOn(
            line -> LogFields.ACTOR_AGENT.equals(LogLines.field(line, LogFields.ACTOR_KIND)))
        .isNotEmpty()
        .allSatisfy(line ->
            assertThat(LogLines.field(line, LogFields.CONNECTION_ID)).isEqualTo(connection));
    assertThat(accessLines)
        .filteredOn(
            line -> LogFields.ACTOR_HUMAN.equals(LogLines.field(line, LogFields.ACTOR_KIND)))
        .isNotEmpty()
        .allSatisfy(line -> assertThat(LogLines.field(line, LogFields.CONNECTION_ID)).isNull());

    // 대상이 다른 주소 · 쿠키만 · 사람 API · 다른 출처
    assertThat(mcp(otherProject, access, "tools/list", Map.of()).getStatus()).isEqualTo(401);
    assertThat(
            mvc.perform(mcpRequest(project, "tools/list", Map.of()).cookie(admin))
                .andReturn()
                .getResponse()
                .getStatus())
        .isEqualTo(401);
    assertThat(
            mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + access).cookie(admin))
                .andReturn()
                .getResponse()
                .getStatus())
        .isEqualTo(401);
    MockHttpServletResponse otherOrigin =
        mvc.perform(
                mcpRequest(project, "tools/list", Map.of())
                    .header("Authorization", "Bearer " + access)
                    .header("Origin", "https://evil.example"))
            .andReturn()
            .getResponse();
    // 필터가 끊는 거절도 다른 실패와 같은 문제 응답(권한 없음)
    assertThat(otherOrigin.getStatus()).isEqualTo(403);
    assertThat(otherOrigin.getContentType()).startsWith("application/problem+json");
    assertThat(body(otherOrigin).path("type").asString())
        .isEqualTo("https://mlaa.dev/problems/action_not_permitted");

    // 새로 고침과 철회까지 돌린 뒤 어디에도 원문이 없다
    JsonNode next = body(token(refreshGrant(refresh)));
    String nextRefresh = next.path("refresh_token").asString();
    assertThat(revoke(nextRefresh).getStatus()).isEqualTo(200);
    assertThat(
            mcp(project, next.path("access_token").asString(), "tools/list", Map.of()).getStatus())
        .isEqualTo(401);
    List<String> secrets =
        List.of(
            handle,
            back.get("code"),
            VERIFIER,
            access,
            refresh,
            next.path("access_token").asString(),
            nextRefresh);
    for (String secret : secrets) {
      assertThat(output.getAll()).doesNotContain(secret);
      for (String table :
          List.of(
              "agent_authorization_request",
              "agent_connection",
              "connection_credential",
              "agent_access_log",
              "audit_log",
              "approval_challenge",
              "approval",
              "rate_counter")) {
        assertThat(
                count(
                    "select count(*) from mlaa."
                        + table
                        + " t where position('"
                        + secret
                        + "' in row_to_json(t)::text) > 0"))
            .as(table)
            .isZero();
      }
    }
    assertThat(count("select count(*) from mlaa.audit_log where action_id = 'P-MCP-CONN'"))
        .isPositive();
  }

  @Test
  void 읽기만_허용한_연결은_쓰기_도구를_쓰지_못한다() throws Exception {
    JsonNode tokens = connect(project, admin, false);
    assertThat(tokens.path("scope").asString()).isEqualTo("mcp:read");
    MockHttpServletResponse refused =
        mcp(
            project,
            tokens.path("access_token").asString(),
            "tools/call",
            Map.of(
                "name",
                "record_create",
                "arguments",
                Map.of("kind", "요구", "title", "막힘", "field_values", Map.of())));
    assertThat(refused.getContentAsString(StandardCharsets.UTF_8)).contains("\"isError\":true");
    assertThat(count("select count(*) from mlaa.agent_access_log where result = '거부'"))
        .isPositive();
    // 새로 고침으로 범위를 넓히지 못한다
    Map<String, String> wider = refreshGrant(tokens.path("refresh_token").asString());
    wider.put("scope", "mcp:read mcp:write");
    assertThat(body(token(wider)).path("error").asString()).isEqualTo("invalid_scope");
  }

  // ------------------------------------------------------------------ 인가 요청의 검사

  @Test
  void 돌아갈_주소는_루프백의_등록한_경로만_받고_거절은_어디로도_보내지_않는다() throws Exception {
    for (String bad :
        List.of(
            "https://localhost:1/callback",
            "http://localhost.evil.example:1234/callback",
            "http://localhost@evil.example/callback",
            "http://evil.example/callback",
            "http://localhost:1/callback#x",
            "http://localhost:1/callback?next=//evil",
            "http://localhost:1/other",
            "http://localhost:1/callback/../x",
            "http://localhost:1//callback",
            "http://LOCALHOST:1/callback",
            "http://127.0.0.2:1/callback",
            "//localhost/callback")) {
      Map<String, String> params = request(project);
      params.put("redirect_uri", bad);
      MockHttpServletResponse response = authorize(params);
      assertThat(response.getStatus()).as(bad).isEqualTo(400);
      assertThat(response.getRedirectedUrl()).as(bad).isNull();
    }
    for (String good :
        List.of(
            "http://localhost:9/callback",
            "http://127.0.0.1:65000/callback",
            "http://[::1]:40000/callback",
            "http://localhost/callback")) {
      Map<String, String> params = request(project);
      params.put("redirect_uri", good);
      assertThat(authorize(params).getStatus()).as(good).isEqualTo(302);
    }
    Map<String, String> unknownClient = request(project);
    unknownClient.put("client_id", UUID.randomUUID().toString());
    assertThat(authorize(unknownClient).getStatus()).isEqualTo(400);
  }

  @Test
  void 대상과_PKCE가_맞지_않으면_요청을_저장하지_않는다() throws Exception {
    for (String resource :
        List.of(
            "",
            oauth.issuer() + "/api/mcp/p/not-a-uuid",
            "https://evil.example/api/mcp/p/" + project,
            resource(project) + "/x",
            oauth.issuer() + "/api/v1/me")) {
      Map<String, String> params = request(project);
      params.put("resource", resource);
      MockHttpServletResponse response = authorize(params);
      assertThat(response.getStatus()).as(resource).isEqualTo(400);
      assertThat(body(response).path("error").asString()).isEqualTo("invalid_target");
    }
    Map<String, String> missing = request(project);
    missing.remove("resource");
    assertThat(body(authorize(missing)).path("error").asString()).isEqualTo("invalid_target");

    Map<String, String> plain = request(project);
    plain.put("code_challenge_method", "plain");
    assertThat(query(authorize(plain).getRedirectedUrl()))
        .containsEntry("error", "invalid_request");
    Map<String, String> noChallenge = request(project);
    noChallenge.remove("code_challenge");
    assertThat(query(authorize(noChallenge).getRedirectedUrl()))
        .containsEntry("error", "invalid_request");
    Map<String, String> scope = request(project);
    scope.put("scope", "mcp:read admin");
    assertThat(query(authorize(scope).getRedirectedUrl())).containsEntry("error", "invalid_scope");
    assertThat(count("select count(*) from mlaa.agent_authorization_request")).isZero();
  }

  // ------------------------------------------------------------------ 동의

  @Test
  void 동의는_저장한_요청과_위조_방지_값과_다시_확인이_모두_맞아야_한다() throws Exception {
    String handle = handle(project);
    String approval = approval(handle, admin, project, true);

    assertThat(
            mvc.perform(
                    post("/api/oauth2/consent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(decision(handle, "approve", approval, true))
                        .cookie(admin))
                .andReturn()
                .getResponse()
                .getStatus())
        .isEqualTo(403);
    assertThat(consent(handle, null, "approve", approval, true).getStatus()).isIn(401, 403);
    // 다시 확인 없이 · 다른 값에 묶인 승인
    assertThat(consent(handle, admin, "approve", UUID.randomUUID().toString(), true).getStatus())
        .isBetween(400, 499);
    assertThat(consent(handle, admin, "approve", approval, false).getStatus()).isBetween(400, 499);
    // 다른 계정이 먼저 연 요청 · 없는 요청은 같은 응답
    assertThat(consentView(handle, admin).getStatus()).isEqualTo(200);
    MockHttpServletResponse stolen = consentView(handle, member);
    MockHttpServletResponse missing = consentView("no-such-request", member);
    assertThat(stolen.getStatus()).isEqualTo(404).isEqualTo(missing.getStatus());
    assertThat(consent(handle, member, "deny", null, false).getStatus()).isEqualTo(404);
    assertThat(count("select count(*) from mlaa.agent_connection")).isZero();

    // 같은 요청의 두 번째 동의는 거부
    assertThat(consent(handle, admin, "approve", approval, true).getStatus()).isEqualTo(200);
    assertThat(consent(handle, admin, "approve", approval, true).getStatus()).isEqualTo(404);
    assertThat(count("select count(*) from mlaa.agent_authorization_request")).isZero();
    assertThat(count("select count(*) from mlaa.connection_credential")).isEqualTo(1);
  }

  @Test
  void 같은_요청의_동시_동의는_하나만_된다() throws Exception {
    String handle = handle(project);
    String approval = approval(handle, admin, project, true);
    List<Integer> statuses;
    try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      var start = new java.util.concurrent.CountDownLatch(1);
      java.util.concurrent.Callable<Integer> post =
          () -> {
            start.await();
            return consent(handle, admin, "approve", approval, true).getStatus();
          };
      var first = pool.submit(post);
      var second = pool.submit(post);
      start.countDown();
      statuses = List.of(first.get(), second.get());
    }
    assertThat(statuses).containsExactlyInAnyOrder(200, 404);
    assertThat(count("select count(*) from mlaa.agent_connection")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.connection_credential")).isEqualTo(1);
  }

  @Test
  void 거절한_요청과_기한_지난_요청으로는_동의하지_못한다() throws Exception {
    String denied = handle(project);
    Map<String, String> back =
        query(body(consent(denied, admin, "deny", null, false)).path("redirect_to").asString());
    assertThat(back).containsEntry("error", "access_denied").containsEntry("state", "st-1");
    assertThat(consentView(denied, admin).getStatus()).isEqualTo(404);

    String expired = handle(project);
    Seeds.run(
        postgres,
        "update mlaa.agent_authorization_request set created_at = now() - interval '20 minutes', expires_at = now() - interval '1 second'");
    assertThat(consentView(expired, admin).getStatus()).isEqualTo(404);
    // 새 요청이 올 때 지난 줄은 지워진다
    handle(project);
    assertThat(count("select count(*) from mlaa.agent_authorization_request")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.agent_connection")).isZero();
  }

  @Test
  void 소유자_계정과_다른_조직의_계정은_동의하지_못한다() throws Exception {
    String byOwner = handle(project);
    assertThat(consentView(byOwner, owner).getStatus()).isIn(200, 403, 404);
    assertThat(consent(byOwner, owner, "approve", UUID.randomUUID().toString(), true).getStatus())
        .isIn(403, 404);

    String byForeigner = handle(project);
    MockHttpServletResponse other = consentView(byForeigner, foreigner);
    String nowhere = handle(UUID.randomUUID().toString());
    MockHttpServletResponse absent = consentView(nowhere, foreigner);
    assertThat(other.getStatus()).isEqualTo(404).isEqualTo(absent.getStatus());
    assertThat(body(other).path("code")).isEqualTo(body(absent).path("code"));
    assertThat(count("select count(*) from mlaa.agent_connection")).isZero();
  }

  @Test
  void 동의는_기억하지_않고_다시_맺으면_같은_연결을_다시_켠다() throws Exception {
    JsonNode first = connect(project, admin, true);
    String connection = text("select id::text from mlaa.agent_connection");
    // 두 번째 인가 요청도 동의 화면으로 간다 — 동의 없이는 코드가 없다
    long codes = count("select count(*) from mlaa.connection_credential");
    MockHttpServletResponse again = authorize(request(project));
    assertThat(again.getRedirectedUrl())
        .contains("/agent-consent?request=")
        .doesNotContain("code=");
    assertThat(count("select count(*) from mlaa.connection_credential")).isEqualTo(codes);

    assertThat(revoke(first.path("refresh_token").asString()).getStatus()).isEqualTo(200);
    assertThat(count("select count(*) from mlaa.agent_connection where revoked_at is not null"))
        .isEqualTo(1);
    assertThat(authorize(request(project)).getRedirectedUrl()).contains("/agent-consent?request=");
    JsonNode second = connect(project, admin, true);
    assertThat(text("select id::text from mlaa.agent_connection")).isEqualTo(connection);
    assertThat(entryStatus(project, first)).isEqualTo(401);
    assertThat(entryStatus(project, second)).isEqualTo(200);
  }

  // ------------------------------------------------------------------ 수명 · 회전

  @Test
  void 인가_코드는_한_번만_짧게_같은_주소와_검증값으로만_바뀐다() throws Exception {
    String code = code(project, admin);
    Map<String, String> otherRedirect = codeGrant(code);
    otherRedirect.put("redirect_uri", REDIRECT + "x");
    assertThat(body(token(otherRedirect)).path("error").asString()).isEqualTo("invalid_grant");
    Map<String, String> otherVerifier = codeGrant(code);
    otherVerifier.put("code_verifier", VERIFIER.replace('0', '1'));
    assertThat(body(token(otherVerifier)).path("error").asString()).isEqualTo("invalid_grant");
    Map<String, String> otherTarget = codeGrant(code);
    otherTarget.put("resource", resource(otherProject));
    assertThat(body(token(otherTarget)).path("error").asString()).isEqualTo("invalid_target");

    JsonNode tokens = body(token(codeGrant(code)));
    assertThat(entryStatus(project, tokens)).isEqualTo(200);
    assertThat(body(token(codeGrant(code))).path("error").asString()).isEqualTo("invalid_grant");
    assertThat(entryStatus(project, tokens)).isEqualTo(401);

    String late = code(project, admin);
    Seeds.run(
        postgres,
        "update mlaa.connection_credential set code_expire_at = now() - interval '1 second' where code_used_at is null");
    assertThat(body(token(codeGrant(late))).path("error").asString()).isEqualTo("invalid_grant");
  }

  @Test
  void 새로_고침은_바뀌고_바로_앞_것은_유예_안에서만_같은_쌍을_받는다() throws Exception {
    JsonNode first = connect(project, admin, true);
    String r1 = first.path("refresh_token").asString();
    JsonNode second = body(token(refreshGrant(r1)));
    assertThat(second.path("refresh_token").asString()).isNotEqualTo(r1);
    assertThat(entryStatus(project, first)).isEqualTo(401);
    assertThat(entryStatus(project, second)).isEqualTo(200);

    long rows = count("select count(*) from mlaa.connection_credential");
    JsonNode same = body(token(refreshGrant(r1)));
    assertThat(same.path("access_token")).isEqualTo(second.path("access_token"));
    assertThat(same.path("refresh_token")).isEqualTo(second.path("refresh_token"));
    assertThat(count("select count(*) from mlaa.connection_credential")).isEqualTo(rows);

    // 두 단계 앞이 되면 유예가 없다
    JsonNode third = body(token(refreshGrant(second.path("refresh_token").asString())));
    assertThat(body(token(refreshGrant(r1))).path("error").asString()).isEqualTo("invalid_grant");
    assertThat(count("select count(*) from mlaa.agent_connection where revoked_at is not null"))
        .isEqualTo(1);
    assertThat(entryStatus(project, third)).isEqualTo(401);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-MCP-CONN' and row_to_json(audit_log)::text like '%재사용 탐지%'"))
        .isPositive();
  }

  @Test
  void 유예가_지난_앞_토큰은_연결을_끊는다() throws Exception {
    JsonNode first = connect(project, admin, true);
    JsonNode second = body(token(refreshGrant(first.path("refresh_token").asString())));
    Seeds.run(
        postgres,
        "update mlaa.connection_credential set rotated_at = now() - interval '1 minute' where rotated_at is not null");
    assertThat(
            body(token(refreshGrant(first.path("refresh_token").asString())))
                .path("error")
                .asString())
        .isEqualTo("invalid_grant");
    assertThat(entryStatus(project, second)).isEqualTo(401);
  }

  @Test
  void 기한이_지난_접근_토큰과_유지_기간이_지난_연결은_끝난다() throws Exception {
    JsonNode tokens = connect(project, admin, true);
    Seeds.run(
        postgres, "update mlaa.connection_credential set expire_at = now() - interval '1 second'");
    assertThat(entryStatus(project, tokens)).isEqualTo(401);
    Seeds.run(
        postgres,
        "update mlaa.connection_credential set refresh_expire_at = now() - interval '1 second'");
    assertThat(
            body(token(refreshGrant(tokens.path("refresh_token").asString())))
                .path("error")
                .asString())
        .isEqualTo("invalid_grant");
    assertThat(count("select count(*) from mlaa.agent_connection where revoked_at is not null"))
        .isEqualTo(1);
  }

  // ------------------------------------------------------------------ 회수 · 사람 쪽 차단

  @Test
  void 내_연결만_보이고_끊으면_다음_호출부터_거절된다() throws Exception {
    JsonNode mine = connect(project, admin, true);
    JsonNode others = connect(project, member, false);
    String path = "/api/v1/projects/" + project + "/agent-connections";
    JsonNode page = body(mvc.perform(get(path).cookie(admin)).andReturn().getResponse());
    assertThat(page.path("mcp_url").asString()).isEqualTo(resource(project));
    assertThat(page.path("items").size()).isEqualTo(1);
    JsonNode item = page.path("items").get(0);
    assertThat(item.path("state").asString()).isEqualTo("유효");
    assertThat(item.path("scope_write").asBoolean()).isTrue();
    assertThat(item.path("client_name").asString()).isEqualTo("코딩 에이전트");
    String id = item.path("id").asString();

    // 소유자 계정에는 연결 권한이 없다
    assertThat(mvc.perform(get(path).cookie(owner)).andReturn().getResponse().getStatus())
        .isIn(403, 404);
    // 남의 연결은 없는 연결과 같다
    assertThat(
            mvc.perform(flows.write(path + "/" + id + "/disconnect", "{}", member))
                .andReturn()
                .getResponse()
                .getStatus())
        .isEqualTo(404);
    assertThat(entryStatus(project, mine)).isEqualTo(200);

    assertThat(
            mvc.perform(flows.write(path + "/" + id + "/disconnect", "{}", admin))
                .andReturn()
                .getResponse()
                .getStatus())
        .isEqualTo(200);
    assertThat(entryStatus(project, mine)).isEqualTo(401);
    assertThat(entryStatus(project, others)).isEqualTo(200);
    JsonNode after = body(mvc.perform(get(path).cookie(admin)).andReturn().getResponse());
    assertThat(after.path("items").get(0).path("state").asString()).isEqualTo("철회됨");
    // 접근 토큰으로는 사람의 연결 연산을 부를 수 없다
    assertThat(
            mvc.perform(
                    get(path)
                        .header(
                            "Authorization", "Bearer " + others.path("access_token").asString()))
                .andReturn()
                .getResponse()
                .getStatus())
        .isEqualTo(401);
  }

  @Test
  void 동의_화면은_허락할_수_없는_까닭을_알려준다() throws Exception {
    JsonNode mine = body(consentView(handle(project), admin));
    assertThat(mine.path("blocked").isNull()).isTrue();
    assertThat(mine.path("idleDays").asInt()).isEqualTo(7);
    assertThat(mine.path("maxDays").asInt()).isEqualTo(30);
    assertThat(body(consentView(handle(project), owner)).path("blocked").asString())
        .isEqualTo("owner_account");
  }

  @Test
  void 구성원_연결을_풀면_그_계정의_에이전트_연결이_모두_끊긴다() throws Exception {
    JsonNode one = connect(project, admin, true);
    JsonNode two = connect(otherProject, admin, true);
    JsonNode others = connect(project, member, true);
    String account =
        body(mvc.perform(get("/api/v1/me").cookie(admin)).andReturn().getResponse())
            .path("id")
            .asString();
    assertThat(
            mvc.perform(flows.write("/api/v1/org/accounts/" + account + "/unlink", "{}", owner))
                .andReturn()
                .getResponse()
                .getStatus())
        .isEqualTo(200);
    assertThat(entryStatus(project, one)).isEqualTo(401);
    assertThat(entryStatus(otherProject, two)).isEqualTo(401);
    assertThat(entryStatus(project, others)).isEqualTo(200);
    assertThat(
            body(token(refreshGrant(one.path("refresh_token").asString())))
                .path("error")
                .asString())
        .isEqualTo("invalid_grant");
    assertThat(count("select count(*) from mlaa.agent_connection where revoked_at is not null"))
        .isEqualTo(2);
  }

  @Test
  void 계정이_폐기되거나_조직이_멈추면_다음_호출부터_거절한다() throws Exception {
    JsonNode tokens = connect(project, admin, true);
    Seeds.run(
        postgres, "update mlaa.member set held_at = now() where email = 'admin@example.test'");
    assertThat(entryStatus(project, tokens)).isEqualTo(401);
    Seeds.run(postgres, "update mlaa.member set held_at = null where email = 'admin@example.test'");
    assertThat(entryStatus(project, tokens)).isEqualTo(200);
    Seeds.run(postgres, "update mlaa.organization set suspended_at = now() where name = '시연 조직'");
    assertThat(entryStatus(project, tokens)).isEqualTo(401);
    assertThat(
            body(token(refreshGrant(tokens.path("refresh_token").asString())))
                .path("error")
                .asString())
        .isEqualTo("invalid_grant");
    assertThat(count("select count(*) from mlaa.audit_log where action_id = 'P-MCP-CONN'"))
        .isPositive();
  }

  // ------------------------------------------------------------------ 끝점의 모양

  @Test
  void 세션_쿠키는_클라이언트_확인이_아니고_쓰지_않는_끝점은_없다() throws Exception {
    JsonNode tokens = connect(project, admin, true);
    Map<String, String> noClient = refreshGrant(tokens.path("refresh_token").asString());
    noClient.remove("client_id");
    assertThat(
            mvc.perform(form("/api/oauth2/token", noClient).cookie(admin))
                .andReturn()
                .getResponse()
                .getStatus())
        .isIn(400, 401);
    assertThat(
            mvc.perform(
                    form(
                            "/api/oauth2/revoke",
                            Map.of("token", tokens.path("refresh_token").asString()))
                        .cookie(admin))
                .andReturn()
                .getResponse()
                .getStatus())
        .isIn(400, 401);
    assertThat(entryStatus(project, tokens)).isEqualTo(200);

    for (String path :
        List.of(
            "/api/oauth2/introspect",
            "/api/oauth2/register",
            "/api/oauth2/device_authorization",
            "/api/oauth2/par",
            "/api/oauth2/jwks",
            "/oauth2/jwks",
            "/oauth2/token",
            "/oauth2/authorize",
            "/connect/register",
            "/userinfo",
            "/.well-known/jwks.json",
            "/.well-known/openid-configuration")) {
      assertThat(
              mvc.perform(post(path).with(csrf()).cookie(admin))
                  .andReturn()
                  .getResponse()
                  .getStatus())
          .as(path)
          .isIn(404, 405);
    }
  }

  @Test
  void 한도를_넘는_토큰_요청은_거절한다() throws Exception {
    List<Integer> statuses = new ArrayList<>();
    for (int i = 0; i < 70; i++) {
      statuses.add(token(refreshGrant("not-a-token-" + i)).getStatus());
    }
    assertThat(statuses).contains(400, 429);
    assertThat(mvc.perform(get("/api/v1/me").cookie(admin)).andReturn().getResponse().getStatus())
        .isEqualTo(200);
  }

  @Test
  void 앱_계정은_해시를_걸지_않으면_자격을_보지_못한다() throws Exception {
    connect(project, admin, true);
    String hex = text("select encode(access_hash, 'hex') from mlaa.connection_credential");
    assertThat(asApp(null)).containsExactly(0L, 0L);
    assertThat(asApp(hex)).containsExactly(1L, 0L);
    assertThat(asApp("00".repeat(32))).containsExactly(0L, 0L);
  }

  // ------------------------------------------------------------------ 입구 닫기 · 다시 열기

  @Test
  void 입구를_닫으면_전부_없는_경로이고_다시_열면_남은_연결이_그대로_쓰인다() throws Exception {
    JsonNode tokens = connect(project, admin, true);
    String access = tokens.path("access_token").asString();
    String refresh = tokens.path("refresh_token").asString();
    long audits = count("select count(*) from mlaa.audit_log");
    long accessLogs = count("select count(*) from mlaa.agent_access_log");
    long requests = count("select count(*) from mlaa.agent_authorization_request");

    org.mockito.Mockito.doReturn(false).when(agents).entryOpen();
    List<MockHttpServletResponse> closed =
        List.of(
            mvc.perform(get("/.well-known/oauth-authorization-server")).andReturn().getResponse(),
            mvc.perform(get("/.well-known/oauth-protected-resource/api/mcp/p/" + project))
                .andReturn()
                .getResponse(),
            authorize(request(project)),
            token(refreshGrant(refresh)),
            revoke(access),
            revoke(refresh),
            mcp(project, access, "tools/list", Map.of()));
    for (MockHttpServletResponse response : closed) {
      assertThat(response.getStatus()).isEqualTo(404);
      assertThat(response.getContentType()).startsWith("application/problem+json");
    }
    // 닫힌 동안에는 기록 · 요청 줄이 생기지 않고 연결 · 토큰은 그대로
    assertThat(count("select count(*) from mlaa.audit_log")).isEqualTo(audits);
    assertThat(count("select count(*) from mlaa.agent_access_log")).isEqualTo(accessLogs);
    assertThat(count("select count(*) from mlaa.agent_authorization_request")).isEqualTo(requests);
    assertThat(count("select count(*) from mlaa.agent_connection where revoked_at is not null"))
        .isZero();
    // 사람 쪽 연결 목록은 닫혀도 열린다
    String path = "/api/v1/projects/" + project + "/agent-connections";
    JsonNode page = body(mvc.perform(get(path).cookie(admin)).andReturn().getResponse());
    assertThat(page.path("items").get(0).path("state").asString()).isEqualTo("유효");

    org.mockito.Mockito.doReturn(true).when(agents).entryOpen();
    assertThat(entryStatus(project, tokens)).isEqualTo(200);
    assertThat(token(refreshGrant(refresh)).getStatus()).isEqualTo(200);
  }

  // ------------------------------------------------------------------ 도우미

  private List<Long> asApp(String hex) throws Exception {
    try (java.sql.Connection db = dev.mlaa.global.testing.DbAccounts.connectAsAdmin(postgres);
        java.sql.Statement statement = db.createStatement()) {
      db.setAutoCommit(false);
      statement.execute("set local role mlaa_app");
      if (hex != null) {
        statement.execute("set local app.scope = 'auth'");
        statement.execute("set local app.auth_key = '" + hex + "'");
      }
      List<Long> counts = new ArrayList<>();
      for (String table : List.of("connection_credential", "agent_connection")) {
        try (java.sql.ResultSet row =
            statement.executeQuery("select count(*) from mlaa." + table)) {
          row.next();
          counts.add(row.getLong(1));
        }
      }
      db.rollback();
      return counts;
    }
  }

  private String newProject(String name, Cookie session) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", session))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private String resource(String projectId) {
    return oauth.issuer() + "/api/mcp/p/" + projectId;
  }

  private Map<String, String> request(String projectId) throws Exception {
    Map<String, String> params = new LinkedHashMap<>();
    params.put("response_type", "code");
    params.put("client_id", CLIENT);
    params.put("redirect_uri", REDIRECT);
    params.put("code_challenge", challenge());
    params.put("code_challenge_method", "S256");
    params.put("resource", resource(projectId));
    params.put("scope", "mcp:read mcp:write");
    params.put("state", "st-1");
    return params;
  }

  private static String challenge() throws Exception {
    return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(
            MessageDigest.getInstance("SHA-256").digest(VERIFIER.getBytes(StandardCharsets.UTF_8)));
  }

  private MockHttpServletResponse authorize(Map<String, String> params) throws Exception {
    MockHttpServletRequestBuilder request = get("/api/oauth2/authorize");
    params.forEach(request::queryParam);
    return mvc.perform(request).andReturn().getResponse();
  }

  private String handle(String projectId) throws Exception {
    return query(authorize(request(projectId)).getRedirectedUrl()).get("request");
  }

  private MockHttpServletResponse consentView(String handle, Cookie session) throws Exception {
    return mvc.perform(get("/api/oauth2/consent").queryParam("request", handle).cookie(session))
        .andReturn()
        .getResponse();
  }

  private static String decision(String handle, String decision, String approval, boolean write) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("request", handle);
    body.put("decision", decision);
    body.put("approval_id", approval);
    body.put("name", "내 노트북");
    body.put("scope_write", write);
    return JSON.writeValueAsString(body);
  }

  private MockHttpServletResponse consent(
      String handle, Cookie session, String decision, String approval, boolean write)
      throws Exception {
    return mvc.perform(
            flows.write(
                "/api/oauth2/consent", decision(handle, decision, approval, write), session))
        .andReturn()
        .getResponse();
  }

  private String approval(String handle, Cookie session, String projectId, boolean write)
      throws Exception {
    return flows.managementApproval(
        session,
        "에이전트 연결",
        null,
        projectId,
        new HashMap<>(Map.of("request", handle, "name", "내 노트북", "scope_write", write)));
  }

  private MockHttpServletResponse approve(
      String handle, Cookie session, String projectId, boolean write) throws Exception {
    MockHttpServletResponse response =
        consent(handle, session, "approve", approval(handle, session, projectId, write), write);
    assertThat(response.getStatus())
        .as(response.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(200);
    return response;
  }

  private String redirectTo(MockHttpServletResponse response) throws Exception {
    return body(response).path("redirect_to").asString();
  }

  private String code(String projectId, Cookie session) throws Exception {
    return query(redirectTo(approve(handle(projectId), session, projectId, true))).get("code");
  }

  private JsonNode connect(String projectId, Cookie session, boolean write) throws Exception {
    String code =
        query(redirectTo(approve(handle(projectId), session, projectId, write))).get("code");
    Map<String, String> grant = codeGrant(code);
    MockHttpServletResponse response = token(grant);
    assertThat(response.getStatus()).as("토큰 교환").isEqualTo(200);
    return body(response);
  }

  private static Map<String, String> codeGrant(String code) {
    Map<String, String> params = new LinkedHashMap<>();
    params.put("grant_type", "authorization_code");
    params.put("client_id", CLIENT);
    params.put("code", code);
    params.put("redirect_uri", REDIRECT);
    params.put("code_verifier", VERIFIER);
    return params;
  }

  private static Map<String, String> refreshGrant(String refresh) {
    Map<String, String> params = new LinkedHashMap<>();
    params.put("grant_type", "refresh_token");
    params.put("client_id", CLIENT);
    params.put("refresh_token", refresh);
    return params;
  }

  private static MockHttpServletRequestBuilder form(String path, Map<String, String> params) {
    MockHttpServletRequestBuilder request =
        post(path).contentType(MediaType.APPLICATION_FORM_URLENCODED);
    params.forEach(request::param);
    return request;
  }

  private MockHttpServletResponse token(Map<String, String> params) throws Exception {
    return mvc.perform(form("/api/oauth2/token", params)).andReturn().getResponse();
  }

  private MockHttpServletResponse revoke(String value) throws Exception {
    return mvc.perform(form("/api/oauth2/revoke", Map.of("client_id", CLIENT, "token", value)))
        .andReturn()
        .getResponse();
  }

  private static MockHttpServletRequestBuilder mcpRequest(
      String projectId, String method, Map<String, Object> params) {
    return post("/api/mcp/p/" + projectId)
        .contentType(MediaType.APPLICATION_JSON)
        .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM)
        .content(
            JSON.writeValueAsString(
                Map.of("jsonrpc", "2.0", "id", 1, "method", method, "params", params)));
  }

  private MockHttpServletResponse mcp(
      String projectId, String access, String method, Map<String, Object> params) throws Exception {
    MockHttpServletRequestBuilder request = mcpRequest(projectId, method, params);
    if (access != null) {
      request.header("Authorization", "Bearer " + access);
    }
    return mvc.perform(request).andReturn().getResponse();
  }

  private int entryStatus(String projectId, JsonNode tokens) throws Exception {
    return mcp(projectId, tokens.path("access_token").asString(), "tools/list", Map.of())
        .getStatus();
  }

  private static JsonNode body(MockHttpServletResponse response) throws Exception {
    return JSON.readTree(response.getContentAsString(StandardCharsets.UTF_8));
  }

  private static Map<String, String> query(String url) {
    Map<String, String> values = new HashMap<>();
    String raw = URI.create(url).getRawQuery();
    for (String pair : raw.split("&", -1)) {
      int at = pair.indexOf('=');
      values.put(
          pair.substring(0, at), URLDecoder.decode(pair.substring(at + 1), StandardCharsets.UTF_8));
    }
    return values;
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private String text(String sql) throws Exception {
    try (java.sql.Connection db = dev.mlaa.global.testing.DbAccounts.connectAsAdmin(postgres);
        java.sql.Statement statement = db.createStatement();
        java.sql.ResultSet row = statement.executeQuery(sql)) {
      row.next();
      return row.getString(1);
    }
  }
}
