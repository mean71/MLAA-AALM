package dev.mlaa.foundation.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 가입 전 이메일 인증번호 — 보내기와 확인, 가입 문 · 초대 · 틀린 횟수 · 한 번만. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class SignupEmailCodeIntegrationTests {

  private static final Pattern DIGITS = Pattern.compile("[0-9]{6}");

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;

  private final JsonMapper json = JsonMapper.builder().build();

  private void admin(String sql) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement()) {
      statement.execute(sql);
    }
  }

  private long count(String sql) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement();
        ResultSet row = statement.executeQuery(sql)) {
      row.next();
      return row.getLong(1);
    }
  }

  @BeforeEach
  void clean() throws SQLException {
    admin(
        """
        delete from mlaa.email_code;
        delete from mlaa.rate_counter;
        delete from mlaa.signup_invitation;
        delete from mlaa.service_control_current;
        delete from mlaa.outside_event;
        """);
    Seeds.dailyCodeLimit(postgres, 1000);
    outbox.clear();
  }

  private void gate(String value) throws SQLException {
    admin(
        """
        insert into mlaa.outside_event (id, kind, at, ctrl, ctrl_value)
        values ('00000000-0000-7000-8000-000000000001', '운영 제어 바꿈', now(), '가입 문', '%s');
        insert into mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
        values ('가입 문', '%s', '00000000-0000-7000-8000-000000000001', now());
        """
            .formatted(value, value));
  }

  /** 초대는 발급자 계정이 있어야 한다 — 씨앗에서는 참조 검사를 잠깐 끄고 초대 한 줄만 넣는다 */
  private void invitation(String code) throws Exception {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement off = admin.createStatement();
        PreparedStatement statement =
            admin.prepareStatement(
                "insert into mlaa.signup_invitation (id, code, expire, issuer_id)"
                    + " values (?, ?, now() + interval '1 day', ?)")) {
      off.execute("set session_replication_role = replica");
      statement.setObject(1, UUID.randomUUID());
      statement.setBytes(
          2, MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.UTF_8)));
      statement.setObject(3, UUID.randomUUID());
      statement.execute();
    }
  }

  private MockHttpServletRequestBuilder write(String path, String body) {
    return post(path)
        .with(csrf())
        .header("Idempotency-Key", UUID.randomUUID().toString())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private JsonNode send(String body) throws Exception {
    return json.readTree(
        mvc.perform(write("/api/v1/auth/email-codes", body))
            .andExpect(status().isAccepted())
            .andExpect(jsonPath("$.flow_token").isString())
            .andExpect(jsonPath("$.expires_at").isString())
            .andExpect(jsonPath("$.resend_after").isString())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private String mailedCode() {
    assertThat(outbox.messages()).hasSize(1);
    Matcher matcher = DIGITS.matcher(outbox.messages().get(0).body());
    assertThat(matcher.find()).isTrue();
    return matcher.group();
  }

  private String verifyBody(String flowToken, String code) {
    return "{\"flow_token\":\"%s\",\"code\":\"%s\"}".formatted(flowToken, code);
  }

  @Test
  void 가입_문이_열려_있으면_번호를_보내고_해시만_남긴다() throws Exception {
    gate("열림");

    JsonNode sent = send("{\"purpose\":\"가입\",\"email\":\"New.User@Example.test\"}");

    String code = mailedCode();
    assertThat(outbox.messages().get(0).to()).isEqualTo("new.user@example.test");
    assertThat(
            count("select count(*) from mlaa.email_code where org_id is null and purpose = '가입'"))
        .isEqualTo(1);
    // 번호 · 주소 · 흐름 값의 원문은 표에 없다
    assertThat(
            count(
                "select count(*) from mlaa.email_code where encode(code_hash, 'escape') like '%"
                    + code
                    + "%' or encode(flow_hash, 'escape') like '%"
                    + sent.path("flow_token").asString().substring(0, 8)
                    + "%'"))
        .isZero();
  }

  @Test
  void 메일을_보내지_못하면_잠시_뒤에_다시_응답이고_다시_받을_수_있다() throws Exception {
    gate("열림");
    outbox.failWith(new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "메일을 보내지 못했습니다"));
    try {
      mvc.perform(
              write(
                  "/api/v1/auth/email-codes", "{\"purpose\":\"가입\",\"email\":\"f@example.test\"}"))
          .andExpect(status().isServiceUnavailable())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/temporarily_unavailable"));
    } finally {
      outbox.failWith(null);
    }

    send("{\"purpose\":\"가입\",\"email\":\"f@example.test\"}");
    assertThat(mailedCode()).hasSize(6);
  }

  @Test
  void 맞는_번호는_한_번만_통한다() throws Exception {
    gate("열림");
    String flow =
        send("{\"purpose\":\"가입\",\"email\":\"a@example.test\"}").path("flow_token").asString();
    String code = mailedCode();

    mvc.perform(write("/api/v1/auth/email-codes/verify", verifyBody(flow, code)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email_code_ids.length()").value(1));

    mvc.perform(write("/api/v1/auth/email-codes/verify", verifyBody(flow, code)))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    assertThat(count("select count(*) from mlaa.email_code where used_at is not null"))
        .isEqualTo(1);
  }

  @Test
  void 틀리면_횟수가_오르고_상한을_넘으면_맞는_번호도_통하지_않는다() throws Exception {
    gate("열림");
    String flow =
        send("{\"purpose\":\"가입\",\"email\":\"b@example.test\"}").path("flow_token").asString();
    String code = mailedCode();
    String wrong = code.equals("000000") ? "111111" : "000000";

    for (int i = 0; i < 5; i++) {
      mvc.perform(write("/api/v1/auth/email-codes/verify", verifyBody(flow, wrong)))
          .andExpect(status().isUnprocessableContent());
    }

    assertThat(count("select max(tries) from mlaa.email_code")).isEqualTo(5);
    mvc.perform(write("/api/v1/auth/email-codes/verify", verifyBody(flow, code)))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 다른_흐름_값으로는_그_번호를_쓰지_못한다() throws Exception {
    gate("열림");
    send("{\"purpose\":\"가입\",\"email\":\"c@example.test\"}");
    String code = mailedCode();

    mvc.perform(write("/api/v1/auth/email-codes/verify", verifyBody("someone-elses-flow", code)))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.email_code where used_at is not null")).isZero();
  }

  @Test
  void 가입_문이_닫혀_있으면_같은_답을_주고_보내지_않는다() throws Exception {
    gate("닫힘");

    send("{\"purpose\":\"가입\",\"email\":\"d@example.test\"}");

    assertThat(outbox.messages()).isEmpty();
    assertThat(count("select count(*) from mlaa.email_code")).isZero();
  }

  @Test
  void 초대만이면_유효한_초대를_낸_때만_보낸다() throws Exception {
    gate("초대만");
    invitation("invite-123");

    send("{\"purpose\":\"가입\",\"email\":\"e@example.test\"}");
    send("{\"purpose\":\"가입\",\"email\":\"e@example.test\",\"invitation_code\":\"wrong\"}");
    assertThat(outbox.messages()).isEmpty();

    send("{\"purpose\":\"가입\",\"email\":\"e@example.test\",\"invitation_code\":\"invite-123\"}");
    assertThat(outbox.messages()).hasSize(1);
  }

  @Test
  void 한_출발지에서_한_시간에_백_번까지_보내고_백한_번째는_429로_막는다() throws Exception {
    gate("열림");

    for (int i = 0; i < 100; i++) {
      send("{\"purpose\":\"가입\",\"email\":\"source%d@example.test\"}".formatted(i));
    }
    mvc.perform(
            write(
                "/api/v1/auth/email-codes",
                "{\"purpose\":\"가입\",\"email\":\"source100@example.test\"}"))
        .andExpect(status().isTooManyRequests())
        // 다시 할 수 있는 때(초) — 한 시간 창이 끝날 때까지
        .andExpect(header().exists("Retry-After"))
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/rate_limited"));
    assertThat(outbox.messages()).hasSize(100);

    // 다른 출발지는 따로 센다 — 같은 장소의 한도가 다 찼어도 다른 곳의 사람은 받는다
    mvc.perform(
            write(
                    "/api/v1/auth/email-codes",
                    "{\"purpose\":\"가입\",\"email\":\"other-place@example.test\"}")
                .with(request -> {
                  request.setRemoteAddr("203.0.113.77");
                  return request;
                }))
        .andExpect(status().isAccepted());
    assertThat(outbox.messages()).hasSize(101);
  }

  @Test
  void 같은_주소로_거듭_요청하면_조용히_보내지_않는다() throws Exception {
    gate("열림");

    for (int i = 0; i < 7; i++) {
      send("{\"purpose\":\"가입\",\"email\":\"f@example.test\"}");
    }

    assertThat(outbox.messages()).hasSize(5);
  }

  @Test
  void 위조_방지_값이나_요청_열쇠가_없으면_받지_않는다() throws Exception {
    gate("열림");
    String body = "{\"purpose\":\"가입\",\"email\":\"g@example.test\"}";

    mvc.perform(
            post("/api/v1/auth/email-codes")
                .header("Idempotency-Key", "k")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isForbidden());
    mvc.perform(
            post("/api/v1/auth/email-codes")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().is4xxClientError());
    assertThat(outbox.messages()).isEmpty();
  }

  @Test
  void 아직_받지_않는_용도와_형식이_틀린_입력은_422() throws Exception {
    gate("열림");

    mvc.perform(write("/api/v1/auth/email-codes", "{\"purpose\":\"활성화\"}"))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            write("/api/v1/auth/email-codes", "{\"purpose\":\"가입\",\"email\":\"not-an-email\"}"))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(write("/api/v1/auth/email-codes/verify", verifyBody("flow", "12ab")))
        .andExpect(status().isUnprocessableContent());
  }
}
