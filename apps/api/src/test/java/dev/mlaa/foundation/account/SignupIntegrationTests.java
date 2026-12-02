package dev.mlaa.foundation.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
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
import tools.jackson.databind.json.JsonMapper;

/** 가입 — 인증번호를 맞힌 뒤에만, 한 트랜잭션에 조직 · 소유자 계정 · 구성원 · 연결 · 주인 역할 · 동의 · 코드 둘. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class SignupIntegrationTests {

  private static final Pattern DIGITS = Pattern.compile("[0-9]{6}");
  private static final String CONSENTS =
      """
      [{"item":"이용약관 동의","legal_kind":"이용약관","legal_version":1,"choice":"동의"},
       {"item":"개인정보 처리방침 고지 확인","legal_kind":"개인정보 처리방침","legal_version":1,"choice":"동의"},
       {"item":"선택 동의(제품 소식 메일)","choice":"거부"}]
      """;

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;

  private final JsonMapper json = JsonMapper.builder().build();

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    outbox.clear();
  }

  private MockHttpServletRequestBuilder write(String path, String body) {
    return post(path)
        .with(csrf())
        .header("Idempotency-Key", UUID.randomUUID().toString())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  /** 인증번호를 받아 맞힌 흐름 */
  private record Verified(String flowToken, String emailCodeId) {}

  private static String invite(@Nullable String invitation) {
    return invitation == null ? "" : ",\"invitation_code\":\"" + invitation + "\"";
  }

  private Verified verifiedEmail(String email, @Nullable String invitation) throws Exception {
    outbox.clear();
    JsonNode sent =
        json.readTree(
            mvc.perform(
                    write(
                        "/api/v1/auth/email-codes",
                        "{\"purpose\":\"가입\",\"email\":\""
                            + email
                            + "\""
                            + invite(invitation)
                            + "}"))
                .andExpect(status().isAccepted())
                .andReturn()
                .getResponse()
                .getContentAsString());
    String flow = sent.path("flow_token").asString();
    assertThat(outbox.messages()).hasSize(1);
    Matcher matcher = DIGITS.matcher(outbox.messages().get(0).body());
    assertThat(matcher.find()).isTrue();
    JsonNode verified =
        json.readTree(
            mvc.perform(
                    write(
                        "/api/v1/auth/email-codes/verify",
                        "{\"flow_token\":\"" + flow + "\",\"code\":\"" + matcher.group() + "\"}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    return new Verified(flow, verified.path("email_code_ids").get(0).asString());
  }

  private String body(
      String email, Verified verified, @Nullable String invitation, String consents) {
    return """
    {"email":"%s","organization_name":"시연 조직","display_name":"민기","flow_token":"%s",
     "email_code_id":"%s","age_confirmed":true,"consents":%s%s}
    """
        .formatted(
            email, verified.flowToken(), verified.emailCodeId(), consents, invite(invitation));
  }

  private ResultActions signup(String body) throws Exception {
    return mvc.perform(write("/api/v1/auth/signup", body));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  @Test
  void 동시에_완료하는_가입은_하루_상한을_넘지_않고_거부된_셈은_되돌린다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified first = verifiedEmail("first-limit@example.test", null);
    Verified second = verifiedEmail("second-limit@example.test", null);
    Seeds.dailySignupLimit(postgres, 1);
    var ready = new java.util.concurrent.CountDownLatch(2);
    var start = new java.util.concurrent.CountDownLatch(1);
    try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      var a =
          pool.submit(() -> {
            ready.countDown();
            start.await();
            return signup(body("first-limit@example.test", first, null, CONSENTS))
                .andReturn()
                .getResponse();
          });
      var b =
          pool.submit(() -> {
            ready.countDown();
            start.await();
            return signup(body("second-limit@example.test", second, null, CONSENTS))
                .andReturn()
                .getResponse();
          });
      try {
        assertThat(ready.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
      } finally {
        start.countDown();
      }
      var replies =
          java.util.List.of(
              a.get(20, java.util.concurrent.TimeUnit.SECONDS),
              b.get(20, java.util.concurrent.TimeUnit.SECONDS));
      assertThat(
              replies.stream()
                  .map(org.springframework.mock.web.MockHttpServletResponse::getStatus)
                  .toList())
          .containsExactlyInAnyOrder(201, 429);
      for (var reply : replies) {
        if (reply.getStatus() == 429) {
          JsonNode problem = json.readTree(reply.getContentAsString());
          assertThat(problem.path("type").asString())
              .isEqualTo("https://mlaa.dev/problems/rate_limited");
          assertThat(problem.has("code")).isFalse();
        }
      }
    } finally {
      start.countDown();
    }
    assertThat(count("select count(*) from mlaa.organization")).isEqualTo(1);
    assertThat(count("select hits from mlaa.rate_counter where bucket = '가입(하루)'")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.outside_event where kind = '가입 상한 닿음'"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.email_code where mem_id is not null")).isEqualTo(1);
  }

  @Test
  void 가입_상한_정책이_없으면_조직을_만들지_않는다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("no-limit-policy@example.test", null);
    Seeds.run(postgres, "delete from mlaa.service_control_current where ctrl = '하루 가입 상한'");
    signup(body("no-limit-policy@example.test", verified, null, CONSENTS))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/temporarily_unavailable"))
        .andExpect(jsonPath("$.code").doesNotExist());
    assertThat(count("select count(*) from mlaa.organization")).isZero();
  }

  @Test
  void 양식_오류는_자바_이름을_JSON_원천_이름으로_돌려준다() throws Exception {
    Verified input = new Verified("잘못된 흐름", UUID.randomUUID().toString());
    signup(
            body("field@example.test", input, null, CONSENTS)
                .replace("\"display_name\":\"민기\"", "\"display_name\":\"\""))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.code").doesNotExist())
        .andExpect(jsonPath("$.errors[0].field").value("/display_name"));
  }

  @Test
  void 지난날의_가입_셈은_오늘_상한에서_빠진다() throws Exception {
    Seeds.gate(postgres, "열림");
    Seeds.dailySignupLimit(postgres, 1);
    String key =
        java.util.HexFormat.of()
            .formatHex(
                java.security.MessageDigest.getInstance("SHA-256")
                    .digest("signup-daily".getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    Seeds.run(
        postgres,
        "insert into mlaa.rate_counter (bucket, key_hash, window_start, hits) "
            + "values ('가입(하루)', decode('"
            + key
            + "', 'hex'), "
            + "(date_trunc('day', now() at time zone 'Asia/Seoul') - interval '1 day') at time zone 'Asia/Seoul', 1)");
    Verified verified = verifiedEmail("new-day@example.test", null);
    signup(body("new-day@example.test", verified, null, CONSENTS)).andExpect(status().isCreated());
    assertThat(count("select count(*) from mlaa.rate_counter where bucket = '가입(하루)' and hits = 1"))
        .isEqualTo(2);
  }

  @Test
  void 가입하면_한_번에_조직과_소유자_계정과_구성원과_주인_역할이_생긴다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("owner@example.test", null);

    JsonNode created =
        json.readTree(
            signup(body("owner@example.test", verified, null, CONSENTS))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.registration_code").isString())
                .andExpect(jsonPath("$.registration_code_expires_at").isString())
                .andExpect(jsonPath("$.recovery_code").isString())
                .andReturn()
                .getResponse()
                .getContentAsString());

    String org = created.path("organization_id").asString();
    String account = created.path("account_id").asString();
    String member = created.path("member_id").asString();
    assertThat(
            count(
                "select count(*) from mlaa.organization where id = '%s' and owner_id = '%s' and name = '시연 조직'"
                    .formatted(org, account)))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.account where kind = '소유자' and id = '" + account + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.member where id = '%s' and email = 'owner@example.test' and email_verified_at is not null"
                    .formatted(member)))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.account_link where acc_id = '" + account + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where subject_id = '%s' and role_class = '주인' and basis_kind = '가입'"
                    .formatted(account)))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.org_policy_version")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.approval_confirm_policy")).isEqualTo(5);
    // 동의 셋 + 만 14세 자기 확인
    assertThat(count("select count(*) from mlaa.consent_record where mem_id = '" + member + "'"))
        .isEqualTo(4);
    assertThat(count("select count(*) from mlaa.activation_code where origin = '가입'")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.recovery_code")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.audit_log where action_id = 'P-PREAUTH-SIGNUP'"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.email_code where mem_id = '" + member + "'"))
        .isEqualTo(1);
    // 코드의 원문은 표에 없다
    assertThat(
            count(
                "select count(*) from mlaa.recovery_code where encode(hash, 'escape') like '%"
                    + created.path("recovery_code").asString().substring(0, 4)
                    + "%'"))
        .isZero();
  }

  @Test
  void 맞힌_번호_하나로는_한_번만_가입된다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("once@example.test", null);
    signup(body("once@example.test", verified, null, CONSENTS)).andExpect(status().isCreated());

    signup(body("once@example.test", verified, null, CONSENTS))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.organization")).isEqualTo(1);
  }

  @Test
  void 인증한_주소와_다른_이메일로는_가입되지_않는다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("real@example.test", null);

    signup(body("other@example.test", verified, null, CONSENTS))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.organization")).isZero();
  }

  @Test
  void 번호를_맞히지_않았으면_가입되지_않는다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified fake = new Verified("no-such-flow", UUID.randomUUID().toString());

    signup(body("nobody@example.test", fake, null, CONSENTS))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.organization")).isZero();
  }

  @Test
  void 초대만이면_초대_하나로_한_번만_가입된다() throws Exception {
    Seeds.gate(postgres, "초대만");
    Seeds.invitation(postgres, "invite-1");
    Verified first = verifiedEmail("first@example.test", "invite-1");
    Verified second = verifiedEmail("second@example.test", "invite-1");

    signup(body("first@example.test", first, null, CONSENTS))
        .andExpect(status().isUnprocessableContent());
    signup(body("first@example.test", first, "invite-1", CONSENTS)).andExpect(status().isCreated());
    signup(body("second@example.test", second, "invite-1", CONSENTS))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.organization")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.signup_invitation where used_at is not null"))
        .isEqualTo(1);
  }

  @Test
  void 가입_문이_닫히면_맞힌_번호가_있어도_거부한다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("late@example.test", null);
    Seeds.gate(postgres, "닫힘");

    signup(body("late@example.test", verified, null, CONSENTS)).andExpect(status().isForbidden());

    assertThat(count("select count(*) from mlaa.organization")).isZero();
  }

  @Test
  void 필수_동의가_없거나_옛_약관이면_가입되지_않는다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("consent@example.test", null);

    signup(
            body(
                "consent@example.test",
                verified,
                null,
                "[{\"item\":\"이용약관 동의\",\"legal_version\":1,\"choice\":\"동의\"}]"))
        .andExpect(status().isUnprocessableContent());
    signup(
            body(
                "consent@example.test",
                verified,
                null,
                "[{\"item\":\"이용약관 동의\",\"legal_version\":9,\"choice\":\"동의\"},"
                    + "{\"item\":\"개인정보 처리방침 고지 확인\",\"choice\":\"동의\"}]"))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.organization")).isZero();
    // 거부된 뒤에도 같은 번호로 다시 낼 수 있다(되돌려졌다)
    signup(body("consent@example.test", verified, null, CONSENTS)).andExpect(status().isCreated());
  }

  private static final String AGE_ITEM = "만 14세 이상 자기 확인";

  private long ageRecords() throws Exception {
    return count("select count(*) from mlaa.consent_record where item = '" + AGE_ITEM + "'");
  }

  @Test
  void 만14세_확인_값이_없으면_가입되지_않고_동의_기록도_없다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("age-missing@example.test", null);

    signup(
            body("age-missing@example.test", verified, null, CONSENTS)
                .replace("\"age_confirmed\":true,", ""))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.errors[0].field").value("/age_confirmed"));

    assertThat(count("select count(*) from mlaa.organization")).isZero();
    assertThat(count("select count(*) from mlaa.consent_record")).isZero();
  }

  @Test
  void 만14세_확인을_거부하면_가입되지_않고_동의_기록도_없다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("age-refused@example.test", null);
    String refusedRow =
        CONSENTS.replace(
            "{\"item\":\"선택 동의",
            "{\"item\":\"" + AGE_ITEM + "\",\"choice\":\"거부\"},{\"item\":\"선택 동의");

    // 확인 칸이 거짓
    signup(
            body("age-refused@example.test", verified, null, CONSENTS)
                .replace("\"age_confirmed\":true", "\"age_confirmed\":false"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.errors[0].field").value("/age_confirmed"));
    // 확인 칸은 참인데 동의 줄이 거부 — 동의로 바꿔 적지 않는다
    signup(body("age-refused@example.test", verified, null, refusedRow))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.errors[0].field").value("/consents/2/choice"));

    assertThat(count("select count(*) from mlaa.organization")).isZero();
    assertThat(count("select count(*) from mlaa.consent_record")).isZero();
  }

  @Test
  void 만14세_이상을_확인하면_가입되고_자기_확인_기록이_하나_남는다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("age-ok@example.test", null);
    String agreedRow =
        CONSENTS.replace(
            "{\"item\":\"선택 동의",
            "{\"item\":\"" + AGE_ITEM + "\",\"choice\":\"동의\"},{\"item\":\"선택 동의");

    signup(body("age-ok@example.test", verified, null, agreedRow)).andExpect(status().isCreated());

    assertThat(ageRecords()).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.consent_record where item = '"
                    + AGE_ITEM
                    + "' and basis = '자기 확인' and choice = '동의' and ldv_kind is null"))
        .isEqualTo(1);
  }

  @Test
  void 제품_기본_역할이_없으면_가입을_닫고_아무것도_남기지_않는다() throws Exception {
    Seeds.gate(postgres, "열림");
    Verified verified = verifiedEmail("early@example.test", null);
    Seeds.run(postgres, "truncate table mlaa.access_role cascade");

    signup(body("early@example.test", verified, null, CONSENTS))
        .andExpect(status().isServiceUnavailable());

    assertThat(count("select count(*) from mlaa.organization")).isZero();
    assertThat(count("select count(*) from mlaa.email_code where mem_id is not null")).isZero();
  }
}
