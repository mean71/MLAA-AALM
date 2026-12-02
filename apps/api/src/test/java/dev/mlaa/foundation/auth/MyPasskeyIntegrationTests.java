package dev.mlaa.foundation.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.OpenApiResponses;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 내 패스키 — 로그인한 본인이 이미 등록된 패스키로 다시 확인한 뒤 새 패스키를 더하고 지운다. 마지막 하나는 지우지 못하고, 남의 패스키는 보이지 않으며, 승인은 그
 * 처리(더하기 · 그 패스키 지우기)에 한 번만 쓰인다. 더한 패스키로 로그인되고 지운 패스키로는 로그인되지 않는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class MyPasskeyIntegrationTests {

  private static final String LIST = "/api/v1/me/passkeys";
  private static final String KIND = "확인 수단 추가·삭제";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private ClientPlatform first;

  @BeforeEach
  void owner() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    outbox.clear();
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "보안 시험 조직");
    first = flows.lastDevice();
  }

  // ---------------------------------------------------------------- 도우미

  private JsonNode list(Cookie session) throws Exception {
    return flows.body(
        mvc.perform(get(LIST).cookie(session))
            .andExpect(status().isOk())
            .andExpect(OpenApiResponses.responseSchema("get", LIST, 200)));
  }

  private String approval(Cookie session, String target) throws Exception {
    return flows.managementApproval(session, KIND, target, null, Map.of());
  }

  /** 새 기기의 패스키를 더한다 — 다시 확인한 승인을 실어 */
  private org.springframework.test.web.servlet.ResultActions add(
      Cookie session, ClientPlatform device, String approval, String label) throws Exception {
    JsonNode options =
        flows.body(
            mvc.perform(flows.write(LIST + "/options", "{}", session)).andExpect(status().isOk()));
    return mvc.perform(
        flows.write(
            LIST,
            "{\"ceremony_id\":\"%s\",\"credential\":%s,\"approval_id\":\"%s\",\"device_label\":\"%s\"}"
                .formatted(
                    options.path("ceremony_id").asString(),
                    flows.attestation(device, options.path("public_key")),
                    approval,
                    label),
            session));
  }

  private org.springframework.test.web.servlet.ResultActions remove(
      Cookie session, String id, String approval) throws Exception {
    return mvc.perform(
        flows.write(
            LIST + "/" + id + "/remove", "{\"approval_id\":\"" + approval + "\"}", session));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  // ---------------------------------------------------------------- 시험

  @Test
  void 다시_확인한_뒤_새_기기의_패스키를_더하고_그_기기로_로그인한다() throws Exception {
    JsonNode before = list(owner);
    assertThat(before.path("items")).hasSize(1);
    assertThat(before.path("items").get(0).path("kind").asString()).isEqualTo("패스키");
    assertThat(before.path("items").get(0).has("removed_at")).isFalse();

    ClientPlatform laptop = flows.device();
    String id =
        flows
            .body(
                add(owner, laptop, approval(owner, null), "발표 노트북").andExpect(status().isCreated()))
            .path("authenticator_id")
            .asString();

    JsonNode after = list(owner);
    assertThat(after.path("items")).hasSize(2);
    assertThat(after.path("items").get(1).path("id").asString()).isEqualTo(id);
    assertThat(after.path("items").get(1).path("label").asString()).isEqualTo("발표 노트북");
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-AUTH-METHOD'"
                    + " and decision = '허용' and target_id = '"
                    + id
                    + "'"))
        .isEqualTo(1);

    // 더한 기기로 로그인된다 — 같은 계정
    Cookie fromLaptop = flows.login(laptop);
    mvc.perform(get("/api/v1/me").cookie(fromLaptop))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("소유자"));
  }

  @Test
  void 승인_없이는_더하지_못하고_한_승인은_한_번만_쓰인다() throws Exception {
    add(owner, flows.device(), UUID.randomUUID().toString(), "모르는 승인")
        .andExpect(status().isUnprocessableContent());
    String approval = approval(owner, null);
    add(owner, flows.device(), approval, "처음").andExpect(status().isCreated());
    add(owner, flows.device(), approval, "다시").andExpect(status().isUnprocessableContent());
    assertThat(list(owner).path("items")).hasSize(2);
  }

  @Test
  void 지우면_그_패스키로는_로그인되지_않고_바뀐_일에_남는다() throws Exception {
    ClientPlatform laptop = flows.device();
    add(owner, laptop, approval(owner, null), "노트북").andExpect(status().isCreated());
    String firstId = list(owner).path("items").get(0).path("id").asString();

    remove(owner, firstId, approval(owner, firstId))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(firstId));

    JsonNode after = list(owner);
    assertThat(after.path("items")).hasSize(2);
    assertThat(after.path("items").get(0).has("removed_at")).isFalse();
    assertThat(after.path("items").get(1).path("id").asString()).isEqualTo(firstId);
    assertThat(after.path("items").get(1).has("removed_at")).isTrue();

    JsonNode options =
        flows.body(
            mvc.perform(flows.write("/api/v1/auth/sessions/options", "{}"))
                .andExpect(status().isOk()));
    mvc.perform(
            flows.write(
                "/api/v1/auth/sessions",
                "{\"ceremony_id\":\"%s\",\"credential\":%s}"
                    .formatted(
                        options.path("ceremony_id").asString(),
                        flows.assertion(first, options.path("public_key")))))
        .andExpect(status().isUnauthorized());
    // 남은 노트북 패스키로는 된다
    flows.login(laptop);
  }

  @Test
  void 마지막_하나는_지우지_못하고_승인은_쓰이지_않는다() throws Exception {
    String only = list(owner).path("items").get(0).path("id").asString();
    String approval = approval(owner, only);
    remove(owner, only, approval)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    assertThat(list(owner).path("items").get(0).has("removed_at")).isFalse();
    assertThat(count("select count(*) from mlaa.approval_use where apr_id = '" + approval + "'"))
        .isZero();
  }

  @Test
  void 내_패스키의_승인으로는_역할을_주지_못한다() throws Exception {
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    String project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"패스키 시험\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String memberId =
        flows
            .body(mvc.perform(get("/api/v1/me").cookie(member)).andExpect(status().isOk()))
            .path("id")
            .asString();
    String grant =
        "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\""
            .formatted(memberId, Seeds.PROJECT_MEMBER_ROLE, project);
    long before = count("select count(*) from mlaa.role_grant");

    // 내 패스키를 다시 확인한 승인을 역할 주기에 실어 보낸다 — 행위가 달라 소비되지 않는다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                grant + ",\"approval_id\":\"" + approval(admin, null) + "\"}",
                admin))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.role_grant")).isEqualTo(before);

    // 같은 본문에 역할 주기의 승인을 실으면 된다 — 거부가 본문 탓이 아니다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants", flows.grantWithApproval(grant + "}", admin), admin))
        .andExpect(status().isCreated());
    assertThat(count("select count(*) from mlaa.role_grant")).isEqualTo(before + 1);
  }

  @Test
  void 지우기_승인은_그_패스키에_묶인다() throws Exception {
    add(owner, flows.device(), approval(owner, null), "둘째").andExpect(status().isCreated());
    JsonNode items = list(owner).path("items");
    String one = items.get(0).path("id").asString();
    String two = items.get(1).path("id").asString();
    // 둘째에 묶인 승인으로 첫째를 지우려 함, 더하기 승인으로 지우려 함
    remove(owner, one, approval(owner, two)).andExpect(status().isUnprocessableContent());
    remove(owner, one, approval(owner, null)).andExpect(status().isUnprocessableContent());
    assertThat(list(owner).path("items").get(0).has("removed_at")).isFalse();
  }

  @Test
  void 남의_패스키는_보이지_않고_목록에도_없다() throws Exception {
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    String ownerKey = list(owner).path("items").get(0).path("id").asString();
    JsonNode mine = list(member);
    assertThat(mine.path("items")).hasSize(1);
    assertThat(mine.path("items").get(0).path("id").asString()).isNotEqualTo(ownerKey);
    remove(member, ownerKey, approval(member, ownerKey)).andExpect(status().isNotFound());
    assertThat(list(owner).path("items").get(0).has("removed_at")).isFalse();
  }
}
