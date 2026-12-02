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
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 서비스 관리의 가입 초대 — 서비스 관리자 계정 + 범위가 서비스인 역할 할당으로만 보고 만들고 회수한다. 코드 원문은 만든 응답에만, 초대는 한 번만 쓰이고, 쓰였거나
 * 기한이 지났거나 회수된 초대는 회수하지 못한다. 다른 계정 종류에는 없는 주소와 같은 답.
 *
 * <p>시험마다 DB를 비우고 설치 명령으로 운영 조직 · 첫 서비스 관리자를 만든 뒤 링크로 첫 접속을 마쳐 로그인한다(가입 문은 기본값 닫힘).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@TestPropertySource(properties = "mlaa.test.context=signup-invitation")
class SignupInvitationIntegrationTests {

  private static final String PATH = "/api/v1/ops/invitations";
  private static final String REVOKE = PATH + "/{invitation_id}/revoke";
  private static final Pattern LINK = Pattern.compile("/activate#(\\S+)");
  private static final Pattern DIGITS = Pattern.compile("\\b\\d{6}\\b");
  private static final String CONSENTS =
      """
      [{"item":"이용약관 동의","legal_kind":"이용약관","legal_version":1,"choice":"동의"},
       {"item":"개인정보 처리방침 고지 확인","legal_kind":"개인정보 처리방침","legal_version":1,"choice":"동의"},
       {"item":"만 14세 이상 자기 확인","choice":"동의"}]
      """;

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

  // ---------------------------------------------------------------- 도우미

  private static LocalDate today() {
    return LocalDate.now(ZoneId.of("Asia/Seoul"));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private ResultActions create(Cookie session, @Nullable String memo, LocalDate until)
      throws Exception {
    String body =
        "{\"expires_on\":\""
            + until
            + "\""
            + (memo == null ? "" : ",\"memo\":\"" + memo + "\"")
            + "}";
    return mvc.perform(flows.write(PATH, body, session));
  }

  private JsonNode created(@Nullable String memo) throws Exception {
    return flows.body(create(admin, memo, today().plusDays(7)).andExpect(status().isCreated()));
  }

  private ResultActions revoke(Cookie session, String id, String reason) throws Exception {
    return mvc.perform(
        flows.write(
            REVOKE.replace("{invitation_id}", id), "{\"reason\":\"" + reason + "\"}", session));
  }

  /** 인증번호를 받아 맞힌 뒤 가입한다 — 초대 코드를 함께 낸다 */
  private ResultActions signup(String email, @Nullable String invitation) throws Exception {
    String invite = invitation == null ? "" : ",\"invitation_code\":\"" + invitation + "\"";
    outbox.clear();
    JsonNode sent =
        flows.body(
            mvc.perform(
                flows.write(
                    "/api/v1/auth/email-codes",
                    "{\"purpose\":\"가입\",\"email\":\"" + email + "\"" + invite + "}")));
    if (outbox.messages().isEmpty()) {
      // 번호가 가지 않았다(초대를 쓸 수 없음) — 맞힌 번호 없이 가입을 시도한다
      return mvc.perform(
          flows.write(
              "/api/v1/auth/signup",
              """
              {"email":"%s","organization_name":"고객 조직","display_name":"가입한 사람","flow_token":"%s",
               "email_code_id":"00000000-0000-7000-8000-000000000001","age_confirmed":true,"consents":%s%s}
              """
                  .formatted(email, sent.path("flow_token").asString(), CONSENTS, invite)));
    }
    Matcher digits = DIGITS.matcher(outbox.messages().get(0).body());
    assertThat(digits.find()).isTrue();
    String flow = sent.path("flow_token").asString();
    JsonNode verified =
        flows.body(
            mvc.perform(
                flows.write(
                    "/api/v1/auth/email-codes/verify",
                    "{\"flow_token\":\"" + flow + "\",\"code\":\"" + digits.group() + "\"}")));
    return mvc.perform(
        flows.write(
            "/api/v1/auth/signup",
            """
            {"email":"%s","organization_name":"고객 조직","display_name":"가입한 사람","flow_token":"%s",
             "email_code_id":"%s","age_confirmed":true,"consents":%s%s}
            """
                .formatted(
                    email,
                    flow,
                    verified.path("email_code_ids").get(0).asString(),
                    CONSENTS,
                    invite)));
  }

  // ---------------------------------------------------------------- 만들기 · 목록

  @Test
  void 초대를_만들면_코드와_링크가_응답에_한_번_실리고_목록과_사건에는_원문이_없다() throws Exception {
    JsonNode made =
        flows.body(
            create(admin, "3월 행사", today().plusDays(7))
                .andExpect(status().isCreated())
                .andExpect(responseSchema("post", PATH, 201)));
    String code = made.path("invitation_code").asString();
    assertThat(code).hasSizeGreaterThanOrEqualTo(40);
    assertThat(made.path("invitation_link").asString()).endsWith("/signup#" + code);

    String list =
        mvc.perform(get(PATH).cookie(admin))
            .andExpect(status().isOk())
            .andExpect(responseSchema(PATH))
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.items[0].id").value(made.path("id").asString()))
            .andExpect(jsonPath("$.items[0].memo").value("3월 행사"))
            .andExpect(jsonPath("$.items[0].status").value("안 쓰임"))
            .andExpect(jsonPath("$.items[0].created_at").exists())
            .andExpect(jsonPath("$.items[0].issued_by").value("운영 담당"))
            .andExpect(jsonPath("$.items[0].used_at").doesNotExist())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(list).doesNotContain(code);

    assertThat(count("select count(*) from mlaa.signup_invitation where octet_length(code) = 32"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.outside_event e join mlaa.signup_invitation i on i.id = e.target"
                    + " where e.kind = '가입 초대 발급' and e.action_id = 'P-OP-INVITE'"
                    + " and e.op_id = i.issuer_id and e.reason is null"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '허용' and action_id = 'P-OP-INVITE'"))
        .isEqualTo(1);
  }

  @Test
  void 메모는_비워도_되고_기한은_오늘부터_30일_뒤까지만_받는다() throws Exception {
    create(admin, null, today()).andExpect(status().isCreated());
    create(admin, null, today().plusDays(30)).andExpect(status().isCreated());
    create(admin, null, today().plusDays(31)).andExpect(status().isUnprocessableContent());
    create(admin, null, today().minusDays(1)).andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write(PATH, "{\"memo\":\"기한 없음\"}", admin))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.signup_invitation where memo is null"))
        .isEqualTo(2);
    // 기한 = 고른 날(서비스 날짜)의 끝
    assertThat(
            count(
                "select count(*) from mlaa.signup_invitation where expire ="
                    + " ((now() at time zone 'Asia/Seoul')::date + 1)::timestamp at time zone 'Asia/Seoul'"))
        .isEqualTo(1);
  }

  @Test
  void 신규_초대가_멈춰_있으면_만들지_않는다() throws Exception {
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        insert into mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
        values ('신규 초대', '중지', '00000000-0000-7000-8000-0000000000e1', now());
        """);

    create(admin, null, today().plusDays(7)).andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.signup_invitation")).isZero();
  }

  @Test
  void 목록은_쪽으로_나누고_상태로_거른다() throws Exception {
    for (int i = 0; i < 3; i++) {
      created("초대 " + i);
    }
    String revoked = created("회수할 초대").path("id").asString();
    revoke(admin, revoked, "잘못 만듦").andExpect(status().isOk());
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        update mlaa.signup_invitation set expire = now() - interval '1 minute' where memo = '초대 0';
        update mlaa.signup_invitation set used_at = now() where memo = '초대 1';
        """);

    mvc.perform(get(PATH).param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.total").value(4))
        .andExpect(jsonPath("$.items.length()").value(4))
        .andExpect(jsonPath("$.items[0].memo").value("회수할 초대"))
        .andExpect(jsonPath("$.items[0].status").value("회수됨"))
        .andExpect(jsonPath("$.items[0].revoke_reason").value("잘못 만듦"));
    mvc.perform(get(PATH).param("filter", "status:안 쓰임").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].memo").value("초대 2"));
    mvc.perform(get(PATH).param("filter", "status:쓰임").cookie(admin))
        .andExpect(jsonPath("$.items[0].memo").value("초대 1"));
    mvc.perform(get(PATH).param("filter", "status:기한 지남").cookie(admin))
        .andExpect(jsonPath("$.items[0].memo").value("초대 0"));
    mvc.perform(get(PATH).param("filter", "status:없는 값").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(PATH).param("size", "7").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(PATH).param("page", "2").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.total").value(4))
        .andExpect(jsonPath("$.items.length()").value(0));
  }

  // ---------------------------------------------------------------- 가입 · 회수

  @Test
  void 초대만일_때_만든_초대로_한_번만_가입되고_쓴_초대는_회수하지_못한다() throws Exception {
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "초대만");
    JsonNode made = created("첫 고객");
    String code = made.path("invitation_code").asString();

    signup("nobody@example.test", null).andExpect(status().isUnprocessableContent());
    signup("first@example.test", code).andExpect(status().isCreated());
    signup("second@example.test", code).andExpect(status().isUnprocessableContent());

    mvc.perform(get(PATH).cookie(admin))
        .andExpect(jsonPath("$.items[0].status").value("쓰임"))
        .andExpect(jsonPath("$.items[0].used_at").exists());
    revoke(admin, made.path("id").asString(), "늦은 회수")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"));
    assertThat(count("select count(*) from mlaa.organization where kind = '고객 조직'")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.outside_event where kind = '가입 초대 회수'")).isZero();
  }

  @Test
  void 회수한_초대와_기한이_지난_초대로는_가입하지_못한다() throws Exception {
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "초대만");
    JsonNode revoked = created("회수할 초대");
    JsonNode expired = created("기한 지날 초대");
    revoke(admin, revoked.path("id").asString(), "잘못 보냄")
        .andExpect(status().isOk())
        .andExpect(responseSchema("post", REVOKE, 200))
        .andExpect(jsonPath("$.revoked_at").exists());
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        update mlaa.signup_invitation set expire = now() - interval '1 minute' where memo = '기한 지날 초대';
        """);

    signup("revoked@example.test", revoked.path("invitation_code").asString())
        .andExpect(status().isUnprocessableContent());
    signup("expired@example.test", expired.path("invitation_code").asString())
        .andExpect(status().isUnprocessableContent());

    // 두 번 회수 · 기한 지난 초대 회수는 그 사이 상태가 바뀐 것으로 답한다
    revoke(admin, revoked.path("id").asString(), "다시").andExpect(status().isConflict());
    revoke(admin, expired.path("id").asString(), "지남").andExpect(status().isConflict());
    revoke(admin, "00000000-0000-7000-8000-00000000dead", "없음").andExpect(status().isNotFound());
    revoke(admin, expired.path("id").asString(), " ").andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.organization where kind = '고객 조직'")).isZero();
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '가입 초대 회수'"
                    + " and reason = '잘못 보냄' and action_id = 'P-OP-INVITE' and op_id is not null"))
        .isEqualTo(1);
  }

  @Test
  void 가입_문이_닫힘이면_초대로도_가입하지_못한다() throws Exception {
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "닫힘");
    String code = created("닫힘 때 초대").path("invitation_code").asString();

    signup("closed@example.test", code).andExpect(status().is4xxClientError());

    assertThat(count("select count(*) from mlaa.organization where kind = '고객 조직'")).isZero();
    assertThat(count("select count(*) from mlaa.signup_invitation where used_at is not null"))
        .isZero();
  }

  // ---------------------------------------------------------------- 판정

  @Test
  void 할당을_회수하면_다음_판정부터_막히고_거부가_감사에_남는다() throws Exception {
    String id = created("회수 전").path("id").asString();
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        insert into mlaa.role_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at)
        select g.id, g.org_id, g.subject_id, g.id, 1, now() from mlaa.role_grant g where g.scope_kind = '서비스';
        """);

    mvc.perform(get(PATH).cookie(admin)).andExpect(status().isForbidden());
    create(admin, null, today().plusDays(7)).andExpect(status().isForbidden());
    revoke(admin, id, "막힘").andExpect(status().isForbidden());

    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부' and action_id = 'P-OP-INVITE'"))
        .isEqualTo(3);
    assertThat(count("select count(*) from mlaa.signup_invitation where revoked_at is null"))
        .isEqualTo(1);
  }

  @Test
  void 조직_소유자에게는_가입_초대_연산이_없는_주소와_같다() throws Exception {
    String id = created("남의 초대").path("id").asString();
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    Cookie owner = flows.ownerSession("owner@example.test", "고객 조직");

    mvc.perform(get(PATH).cookie(owner)).andExpect(status().isNotFound());
    create(owner, null, today().plusDays(7)).andExpect(status().isNotFound());
    revoke(owner, id, "남의 것").andExpect(status().isNotFound());
    mvc.perform(get(PATH)).andExpect(status().isUnauthorized());

    assertThat(count("select count(*) from mlaa.signup_invitation where revoked_at is null"))
        .isEqualTo(1);
  }
}
