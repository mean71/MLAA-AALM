package dev.mlaa.foundation.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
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
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** 구성원 등록 → 업무 계정 발급 → 연결 → 첫 접속(이메일 인증 · 패스키) → 업무 계정으로 로그인, 그리고 권한 판정. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class OrgAccountIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired javax.sql.DataSource dataSource;

  private PasskeyFlows flows;

  @Test
  void 별도_감사용_연결에도_DB_대기_상한이_걸린다() throws Exception {
    // 동시에 두 연결을 빌려 본 처리와 REQUIRES_NEW 양쪽의 초기 설정을 확인한다.
    try (var outer = dataSource.getConnection();
        var audit = dataSource.getConnection()) {
      for (var connection : java.util.List.of(outer, audit)) {
        try (var statement = connection.createStatement();
            var result =
                statement.executeQuery(
                    "select current_setting('lock_timeout'), current_setting('statement_timeout')")) {
          assertThat(result.next()).isTrue();
          assertThat(result.getString(1)).isEqualTo("5s");
          assertThat(result.getString(2)).isEqualTo("30s");
        }
      }
    }
  }

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private String memberRoleGrant() {
    return "{\"role_grants\":[{\"role_id\":\"" + Seeds.MEMBER_ROLE + "\",\"scope_kind\":\"조직\"}]}";
  }

  /** 소유자가 구성원을 등록하고 업무 계정을 발급해 연결한다 — 활성화 코드와 계정 ID */
  private JsonNode issueLinked(Cookie owner, String email) throws Exception {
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
                mvc.perform(flows.write("/api/v1/org/accounts", memberRoleGrant(), owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    JsonNode linked =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/accounts/" + account + "/link",
                        "{\"member_id\":\"" + member + "\"}",
                        owner))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.activation_code").isString())
                .andExpect(jsonPath("$.activation_code_expires_at").isString()));
    ObjectNode detail =
        (ObjectNode) flows.body(mvc.perform(get("/api/v1/org/accounts/" + account).cookie(owner)));
    detail.put("activation_code", linked.path("activation_code").asString());
    return detail;
  }

  @Test
  void 구성원을_등록하고_업무_계정을_발급해_연결하면_그_사람이_첫_접속을_마치고_로그인한다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");

    JsonNode issued = issueLinked(owner, "worker@example.test");
    String account = issued.path("id").asString();
    String code = issued.path("activation_code").asString();
    assertThat(issued.path("kind").asString()).isEqualTo("작업");
    assertThat(issued.path("linked").asBoolean()).isTrue();
    assertThat(issued.path("email_state").asString()).isEqualTo("미인증");
    assertThat(issued.path("role_grants").get(0).path("state").asString()).isEqualTo("유효");
    // 활성화 코드의 원문은 표에 없다
    assertThat(
            count(
                "select count(*) from mlaa.activation_code where origin = '연결 발급' and encode(hash, 'escape') like '%"
                    + code.substring(0, 8)
                    + "%'"))
        .isZero();

    // 이메일 인증 전에는 패스키를 등록하지 못한다
    mvc.perform(
            flows.write("/api/v1/auth/passkeys/options", "{\"activation_code\":\"" + code + "\"}"))
        .andExpect(status().isUnprocessableContent());

    flows.verifyEmailForActivation(code);
    assertThat(outbox.messages().get(0).to()).isEqualTo("worker@example.test");
    ClientPlatform device = flows.registerPasskey(code);
    Cookie worker = flows.login(device);

    mvc.perform(get("/api/v1/me").cookie(worker))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(account))
        .andExpect(jsonPath("$.kind").value("작업"))
        .andExpect(jsonPath("$.member_name").value("김업무"))
        .andExpect(jsonPath("$.org_name").value("시연 조직"));
    mvc.perform(get("/api/v1/org/accounts").cookie(owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items.length()").value(2));
    mvc.perform(get("/api/v1/org/accounts/" + account).cookie(owner))
        .andExpect(jsonPath("$.email_state").value("인증됨"));
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '허용' and action_id in"
                    + " ('P-MEMBER-WRITE', 'P-ACCOUNT-ISSUE', 'P-ACCOUNT-LINK')"))
        .isEqualTo(3);
  }

  @Test
  void 첫_접속_화면은_활성화_코드로_열릴_계정을_확인하고_링크_메일은_청할_때만_나간다() throws Exception {
    Cookie owner = flows.ownerSession("owner4@example.test", "넷째 조직");
    JsonNode issued = issueLinked(owner, "invited@example.test");
    String code = issued.path("activation_code").asString();
    // 메일을 청하지 않은 연결은 메일을 내지 않는다
    assertThat(outbox.messages().stream().filter(m -> m.body().contains("/activate#"))).isEmpty();

    mvc.perform(
            flows.write("/api/v1/auth/activation/check", "{\"activation_code\":\"" + code + "\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.valid").value(true))
        .andExpect(jsonPath("$.account_kind").value("작업"))
        .andExpect(jsonPath("$.account_display").value("김업무 · 작업"))
        .andExpect(jsonPath("$.email_verified").value(false));
    mvc.perform(
            flows.write("/api/v1/auth/activation/check", "{\"activation_code\":\"no-such-code\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.valid").value(false))
        .andExpect(jsonPath("$.account_display").doesNotExist());

    flows.verifyEmailForActivation(code);
    mvc.perform(
            flows.write("/api/v1/auth/activation/check", "{\"activation_code\":\"" + code + "\"}"))
        .andExpect(jsonPath("$.email_verified").value(true));
    flows.registerPasskey(code);
    // 쓴 코드는 더 열리지 않는다
    mvc.perform(
            flows.write("/api/v1/auth/activation/check", "{\"activation_code\":\"" + code + "\"}"))
        .andExpect(jsonPath("$.valid").value(false));

    // 링크 메일을 청하면 그 구성원의 주소로, 화면의 첫 접속 주소와 코드가 든 메일이 나간다
    String member =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/members",
                            "{\"name\":\"박링크\",\"email\":\"link@example.test\"}",
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String account =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/org/accounts", memberRoleGrant(), owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    outbox.clear();
    String mailed =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/accounts/" + account + "/link",
                            "{\"member_id\":\"" + member + "\",\"send_link_mail\":true}",
                            owner))
                    .andExpect(status().isCreated()))
            .path("activation_code")
            .asString();
    assertThat(outbox.messages()).hasSize(1);
    assertThat(outbox.messages().get(0).to()).isEqualTo("link@example.test");
    assertThat(outbox.messages().get(0).body())
        .contains(auth.allowedOrigins().get(0) + "/activate#" + mailed);
    // 거부된 연결(이미 연결된 계정)은 메일을 내지 않는다
    outbox.clear();
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + account + "/link",
                "{\"member_id\":\"" + member + "\",\"send_link_mail\":true}",
                owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(outbox.messages()).isEmpty();
  }

  @Test
  void 링크_메일을_보내지_못해도_연결은_저장되고_코드가_응답에_나온다() throws Exception {
    Cookie owner = flows.ownerSession("owner-mailfail@example.test", "메일 실패 조직");
    String member =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/members",
                            "{\"name\":\"한메일\",\"email\":\"mailfail@example.test\"}",
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String account =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/org/accounts", memberRoleGrant(), owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    outbox.clear();
    outbox.failWith(new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "메일을 보내지 못했습니다"));
    try {
      String code =
          flows
              .body(
                  mvc.perform(
                          flows.write(
                              "/api/v1/org/accounts/" + account + "/link",
                              "{\"member_id\":\"" + member + "\",\"send_link_mail\":true}",
                              owner))
                      .andExpect(status().isCreated()))
              .path("activation_code")
              .asString();
      assertThat(code).isNotBlank();
      assertThat(outbox.messages()).isEmpty();
      assertThat(
              count(
                  "select count(*) from mlaa.account_link where acc_id = '"
                      + account
                      + "' and unlinked_at is null"))
          .isEqualTo(1);
    } finally {
      outbox.clear();
    }
  }

  @Test
  void 권한이_없는_계정의_쓰기는_403이고_거부가_감사에_남는다() throws Exception {
    Cookie owner = flows.ownerSession("owner2@example.test", "둘째 조직");
    JsonNode issued = issueLinked(owner, "viewer@example.test");
    String code = issued.path("activation_code").asString();
    flows.verifyEmailForActivation(code);
    Cookie worker = flows.login(flows.registerPasskey(code));

    // 조직 구성원 기본 역할에는 허용 행위가 없다 — 계정 목록도 보지 못한다
    mvc.perform(get("/api/v1/org/accounts").cookie(worker)).andExpect(status().isForbidden());
    mvc.perform(
            flows.write(
                "/api/v1/org/members", "{\"name\":\"x\",\"email\":\"x@example.test\"}", worker))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    mvc.perform(flows.write("/api/v1/org/accounts", "{\"role_grants\":[]}", worker))
        .andExpect(status().isForbidden());

    assertThat(count("select count(*) from mlaa.member")).isEqualTo(2);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부' and reason = '행위_권한_없음'"))
        .isEqualTo(3);
  }

  @Test
  void 주인_역할은_줄_수_없고_소유자_계정과_이미_연결된_계정에는_연결하지_못한다() throws Exception {
    Cookie owner = flows.ownerSession("owner3@example.test", "셋째 조직");
    JsonNode issued = issueLinked(owner, "taken@example.test");
    String ownerAccount =
        flows.body(mvc.perform(get("/api/v1/me").cookie(owner))).path("id").asString();
    String member = issued.path("member_id").asString();

    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\""
                    + Seeds.OWNER_ROLE
                    + "\",\"scope_kind\":\"조직\"}]}",
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + ownerAccount + "/link",
                "{\"member_id\":\"" + member + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    // 대상과 주체가 같은 계정이다. 연결 잠금을 잡은 채 독립 감사가 끝나야 한다.
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부'"
                    + " and action_id = 'P-ACCOUNT-LINK' and acc_id = '"
                    + ownerAccount
                    + "' and target_id = '"
                    + ownerAccount
                    + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부'"
                    + " and action_id = 'P-ACCOUNT-ISSUE' and target_id is null"))
        .isEqualTo(1);
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + issued.path("id").asString() + "/link",
                "{\"member_id\":\"" + member + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + UUID.randomUUID() + "/link",
                "{\"member_id\":\"" + member + "\"}",
                owner))
        .andExpect(status().isNotFound());

    // 거부된 발급은 계정을 남기지 않는다
    assertThat(count("select count(*) from mlaa.account")).isEqualTo(2);
  }

  @Test
  void 다른_조직의_계정은_보이지_않는다() throws Exception {
    Cookie first = flows.ownerSession("a@example.test", "가 조직");
    JsonNode issued = issueLinked(first, "a-worker@example.test");
    Cookie second = flows.ownerSession("b@example.test", "나 조직");

    mvc.perform(get("/api/v1/org/accounts").cookie(second)).andExpect(jsonPath("$.total").value(1));
    mvc.perform(get("/api/v1/org/accounts/" + issued.path("id").asString()).cookie(second))
        .andExpect(status().isNotFound());
  }

  @Test
  void 로그인하지_않으면_조직_연산은_401() throws Exception {
    mvc.perform(get("/api/v1/org/accounts")).andExpect(status().isUnauthorized());
    mvc.perform(flows.write("/api/v1/org/members", "{\"name\":\"x\",\"email\":\"x@example.test\"}"))
        .andExpect(status().isUnauthorized());
  }
}
