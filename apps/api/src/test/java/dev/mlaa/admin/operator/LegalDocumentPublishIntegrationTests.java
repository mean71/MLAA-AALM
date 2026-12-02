package dev.mlaa.admin.operator;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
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
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 서비스 관리의 고지 문서 게시 — 서비스 관리자 계정 + 서비스 범위 할당 + 그 게시에 묶인 본인 패스키 다시 확인으로만 새 버전을 올린다. 게시한 버전은 고치거나 지울 수
 * 없고, 가입은 그때 시행 중인 버전에 동의를 남긴다. 운영 고지(운영 주체 · 문의 주소 · 제공 범위 · 운영 기간)도 같은 길로 게시한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@TestPropertySource(
    properties = {"mlaa.test.context=legal-document", "mlaa.notice.contact-email=ask@example.test"})
class LegalDocumentPublishIntegrationTests {

  private static final String PATH = "/api/v1/ops/legal-documents";
  private static final String PUBLIC = "/api/v1/public/legal-documents";
  private static final Pattern LINK = Pattern.compile("/activate#(\\S+)");
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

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

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private static String today(int plusDays) {
    return LocalDate.now(SERVICE_ZONE).plusDays(plusDays).toString();
  }

  private static String sha256(String text) throws Exception {
    return HexFormat.of()
        .formatHex(
            MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
  }

  /** 게시에 묶인 승인 — 서버와 같은 열쇠 */
  private String approve(String kind, String date, String summary, String body) throws Exception {
    return approve(kind, date, summary, body, false);
  }

  private String approve(String kind, String date, String summary, String body, boolean adverse)
      throws Exception {
    Map<String, Object> inputs = new HashMap<>();
    inputs.put("adverse", adverse);
    inputs.put("kind", kind);
    inputs.put("effective_date", date);
    inputs.put("summary", summary);
    inputs.put("body_sha256", sha256(body));
    return flows.managementApproval(admin, "고지 게시", null, null, inputs);
  }

  private static String request(
      String kind, String date, String summary, String body, @Nullable String approval) {
    return "{\"kind\":\"%s\",\"effective_date\":\"%s\",\"summary\":\"%s\",\"body\":\"%s\"%s}"
        .formatted(
            kind,
            date,
            summary,
            body,
            approval == null ? "" : ",\"approval_id\":\"" + approval + "\"");
  }

  private ResultActions publish(Cookie session, String body) throws Exception {
    return mvc.perform(flows.write(PATH, body, session));
  }

  /** 승인을 받아 게시한다 */
  private ResultActions publishApproved(String kind, String date, String summary, String body)
      throws Exception {
    return publish(admin, request(kind, date, summary, body, approve(kind, date, summary, body)));
  }

  /** 불리한 변경 표지를 달아 게시한다 */
  private ResultActions publishAdverse(String kind, String date, String summary, String body)
      throws Exception {
    String approval = approve(kind, date, summary, body, true);
    String json = request(kind, date, summary, body, approval);
    return publish(admin, json.substring(0, json.length() - 1) + ",\"adverse\":true}");
  }

  /** 가입자 한 명 — 고객 조직 하나(참조 검사는 끄고 넣는다) */
  private void customer() throws Exception {
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        insert into mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver)
        values ('1d000000-0000-4000-8000-0000000000a1', '고객', '고객 조직',
                '1d000000-0000-4000-8000-0000000000b1', 'Asia/Seoul', 1, 1);
        """);
  }

  // ---------------------------------------------------------------- 게시

  @Test
  void 서비스_관리자는_패스키_다시_확인으로_새_버전을_게시하고_공개_화면과_사건에_남는다() throws Exception {
    long allowed =
        count(
            "select count(*) from mlaa.audit_log where decision = '허용'"
                + " and action_id = 'P-OP-LEGAL-DOC'");
    publishApproved("이용약관", today(0), "공개 시범 약관 첫 본문", "제1조 목적")
        .andExpect(responseSchema("post", PATH, 201))
        .andExpect(jsonPath("$.kind").value("이용약관"))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.event_id").exists());

    mvc.perform(get(PUBLIC).param("kind", "이용약관"))
        .andExpect(responseSchema(PUBLIC))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.body").value("제1조 목적"))
        .andExpect(jsonPath("$.history[0].version").value(2))
        .andExpect(jsonPath("$.history[0].summary").value("공개 시범 약관 첫 본문"))
        .andExpect(jsonPath("$.history[1].version").value(1));
    // 다른 종류는 그대로
    mvc.perform(get(PUBLIC).param("kind", "개인정보 처리방침")).andExpect(jsonPath("$.version").value(1));

    // 조직 밖 사건 한 줄 — 처리자 · 사유 = 바뀐 요지 · 근거 = 문서 · 버전 · 승인, 게시 시각과 같은 때
    assertThat(
            count(
                "select count(*) from mlaa.outside_event e join mlaa.legal_notice_version v"
                    + " on v.kind = '이용약관' and v.ver = 2 and v.posted_at = e.at"
                    + " where e.kind = '고지 문서 게시' and e.op_id is not null"
                    + " and e.action_id = 'P-OP-LEGAL-DOC' and e.reason = '공개 시범 약관 첫 본문'"
                    + " and e.basis like '문서=이용약관;버전=2;%;승인=%'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '허용'"
                    + " and action_id = 'P-OP-LEGAL-DOC'"))
        .isGreaterThan(allowed);
    // 새 버전은 다시 동의가 필요 없는 버전으로 남는다
    assertThat(
            count(
                "select count(*) from mlaa.legal_notice_version"
                    + " where kind = '이용약관' and ver = 2 and reconsent = false"))
        .isEqualTo(1);
  }

  @Test
  void 다시_확인이_없거나_다른_입력의_승인이면_게시하지_않는다() throws Exception {
    long versions = count("select count(*) from mlaa.legal_notice_version");
    long events = count("select count(*) from mlaa.outside_event where kind = '고지 문서 게시'");

    // 승인 없음 — 형식에서 거부
    publish(admin, request("이용약관", today(0), "요지", "본문", null))
        .andExpect(status().isUnprocessableContent());
    // 다른 본문으로 받은 승인 — 그 게시에 묶이지 않아 거부
    String other = approve("이용약관", today(0), "요지", "다른 본문");
    publish(admin, request("이용약관", today(0), "요지", "본문", other))
        .andExpect(status().isUnprocessableContent());
    // 다른 시행일로 받은 승인도 같다
    String date = approve("이용약관", today(1), "요지", "본문");
    publish(admin, request("이용약관", today(0), "요지", "본문", date))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.legal_notice_version")).isEqualTo(versions);
    assertThat(count("select count(*) from mlaa.outside_event where kind = '고지 문서 게시'"))
        .isEqualTo(events);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부'"
                    + " and action_id = 'P-OP-LEGAL-DOC'"))
        .isGreaterThanOrEqualTo(2);

    // 승인은 한 번만 — 쓴 승인으로 다시 게시하지 못한다(새 요청 번호)
    String once = approve("개인정보 처리방침", today(0), "요지", "처리방침 본문");
    publish(admin, request("개인정보 처리방침", today(0), "요지", "처리방침 본문", once))
        .andExpect(status().isCreated());
    publish(admin, request("개인정보 처리방침", today(0), "요지", "처리방침 본문", once))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.legal_notice_version where kind = '개인정보 처리방침'"))
        .isEqualTo(2);
  }

  @Test
  void 조직_소유자에게는_없는_주소이고_서비스_범위_할당을_거두면_403이다() throws Exception {
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    Cookie owner = flows.ownerSession("owner@example.test", "고객 조직");
    publish(owner, request("이용약관", today(0), "요지", "본문", null)).andExpect(status().isNotFound());
    // 조직 계정은 「고지 게시」 승인 화면도 열지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"고지 게시\",\"target_version\":1,\"request_digest\":\""
                    + "0".repeat(64)
                    + "\"}",
                owner))
        .andExpect(status().isForbidden());

    String approval = approve("이용약관", today(0), "요지", "본문");
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        insert into mlaa.role_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at)
        select g.id, g.org_id, g.subject_id, g.id, 1, now() from mlaa.role_grant g where g.scope_kind = '서비스';
        """);
    publish(admin, request("이용약관", today(0), "요지", "본문", approval))
        .andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.legal_notice_version where kind = '이용약관'"))
        .isEqualTo(1);
  }

  // ---------------------------------------------------------------- 버전 · 무결성

  @Test
  void 버전은_차례로_오르고_시행_예약은_시행일까지_지금_버전을_바꾸지_않는다() throws Exception {
    publishApproved("이용약관", today(0), "둘째", "본문 2").andExpect(jsonPath("$.version").value(2));
    publishApproved("이용약관", today(3), "셋째 — 예약", "본문 3").andExpect(jsonPath("$.version").value(3));

    // 시행 예약 버전은 이력에 미리 보이고 지금 버전은 그대로
    mvc.perform(get(PUBLIC).param("kind", "이용약관"))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.history[0].version").value(3));
    mvc.perform(get(PUBLIC).param("kind", "이용약관").param("version", "3"))
        .andExpect(jsonPath("$.body").value("본문 3"));

    // 앞 버전(예약)의 시행일보다 이른 시행일 · 지난날은 거부
    publishApproved("이용약관", today(1), "넷째", "본문 4").andExpect(status().isUnprocessableContent());
    publishApproved("이용약관", today(-1), "어제", "본문").andExpect(status().isUnprocessableContent());
    // 모르는 종류는 올리지 않는다
    publishApproved("아무 문서", today(0), "요지", "본문").andExpect(status().isUnprocessableContent());
    assertThat(count("select max(ver) from mlaa.legal_notice_version where kind = '이용약관'"))
        .isEqualTo(3);
  }

  @Test
  void 같은_요청_번호로_다시_오면_처음_결과를_주고_한_줄만_남는다() throws Exception {
    String approval = approve("이용약관", today(0), "요지", "본문");
    String body = request("이용약관", today(0), "요지", "본문", approval);
    String first =
        send(body, "legal-same-key")
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String again =
        send(body, "legal-same-key")
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(again).isEqualTo(first);
    assertThat(count("select count(*) from mlaa.outside_event where kind = '고지 문서 게시'"))
        .isEqualTo(1);
    assertThat(count("select max(ver) from mlaa.legal_notice_version where kind = '이용약관'"))
        .isEqualTo(2);
  }

  private ResultActions send(String body, String key) throws Exception {
    return mvc.perform(
        post(PATH)
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body)
            .cookie(admin));
  }

  @Test
  void 게시한_버전은_앱_계정으로_고치거나_지울_수_없고_고치는_연산도_없다() throws Exception {
    publishApproved("이용약관", today(0), "요지", "본문").andExpect(status().isCreated());
    try (Connection app = DbAccounts.connect(postgres, DbAccounts.APP);
        Statement statement = app.createStatement()) {
      assertThatThrownBy(() ->
              statement.executeUpdate(
                  "update mlaa.legal_notice_version set body = '바꿈' where kind = '이용약관'"))
          .isInstanceOf(SQLException.class)
          .hasMessageContaining("permission denied");
      assertThatThrownBy(() ->
              statement.executeUpdate("delete from mlaa.legal_notice_version where kind = '이용약관'"))
          .isInstanceOf(SQLException.class)
          .hasMessageContaining("permission denied");
    }
    mvc.perform(flows.put(PATH, "{}", admin)).andExpect(status().is4xxClientError());
    assertThat(
            count(
                "select count(*) from mlaa.legal_notice_version"
                    + " where kind = '이용약관' and ver = 2 and body = '본문'"))
        .isEqualTo(1);
  }

  // ---------------------------------------------------------------- 가입 · 공개 값 · 세션

  @Test
  void 가입은_그때_시행_중인_새_버전에_동의를_남긴다() throws Exception {
    publishApproved("이용약관", today(0), "새 약관", "새 본문").andExpect(status().isCreated());
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");

    // 옛 버전에 동의하면 거부
    assertThatThrownBy(() -> flows.signup("old@example.test", "옛 조직", 1))
        .isInstanceOf(AssertionError.class);
    flows.signup("new@example.test", "새 조직", 2);
    assertThat(
            count(
                "select count(*) from mlaa.consent_record c join mlaa.member m"
                    + " on m.id = c.mem_id and m.email = 'new@example.test'"
                    + " where c.item = '이용약관 동의' and c.ldv_kind = '이용약관' and c.ldv_ver = 2"))
        .isEqualTo(1);
  }

  @Test
  void 운영_고지도_게시하고_공개_조회가_그_본문을_준다() throws Exception {
    mvc.perform(get(PUBLIC).param("kind", "운영 고지")).andExpect(status().isNotFound());
    publishApproved("운영 고지", today(0), "운영 주체와 문의", "운영: MLAA 운영자(개인)")
        .andExpect(responseSchema("post", PATH, 201))
        .andExpect(jsonPath("$.kind").value("운영 고지"))
        .andExpect(jsonPath("$.version").value(1));
    mvc.perform(get(PUBLIC).param("kind", "운영 고지"))
        .andExpect(responseSchema(PUBLIC))
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.body").value("운영: MLAA 운영자(개인)"));
  }

  // ---------------------------------------------------------------- 안내 기간

  @Test
  void 가입자가_있으면_일반_변경은_게시일부터_7일_뒤_이후에_시행하고_모자라면_가장_이른_날을_알린다() throws Exception {
    customer();
    publishApproved("이용약관", today(6), "일반 변경", "본문 2")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/effective_date"))
        .andExpect(
            jsonPath("$.errors[0].message").value(org.hamcrest.Matchers.containsString(today(7))));
    publishApproved("이용약관", today(0), "일반 변경", "본문 2").andExpect(status().isUnprocessableContent());
    publishApproved("이용약관", today(7), "일반 변경", "본문 2")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.adverse").value(false));
    // 시행 전이라 지금 버전은 그대로, 이력에 미리 보인다
    mvc.perform(get(PUBLIC).param("kind", "이용약관"))
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.history[0].version").value(2))
        .andExpect(jsonPath("$.history[0].adverse").value(false));
  }

  @Test
  void 가입자가_있으면_불리한_변경은_30일_뒤_이후이고_표지가_버전과_사건에_남는다() throws Exception {
    customer();
    publishAdverse("개인정보 처리방침", today(29), "불리한 변경", "본문 2")
        .andExpect(status().isUnprocessableContent())
        .andExpect(
            jsonPath("$.errors[0].message").value(org.hamcrest.Matchers.containsString(today(30))));
    // 표지 없이 받은 승인으로 표지를 단 게시는 못 한다(승인은 표지에 묶인다)
    String plain = approve("개인정보 처리방침", today(30), "불리한 변경", "본문 2");
    String json = request("개인정보 처리방침", today(30), "불리한 변경", "본문 2", plain);
    publish(admin, json.substring(0, json.length() - 1) + ",\"adverse\":true}")
        .andExpect(status().isUnprocessableContent());
    publishAdverse("개인정보 처리방침", today(30), "불리한 변경", "본문 2")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.adverse").value(true));
    mvc.perform(get(PUBLIC).param("kind", "개인정보 처리방침"))
        .andExpect(responseSchema(PUBLIC))
        .andExpect(jsonPath("$.history[0].adverse").value(true));
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '고지 문서 게시'"
                    + " and basis like '문서=개인정보 처리방침;버전=2;%;불리한 변경=예;%'"))
        .isEqualTo(1);
  }

  @Test
  void 가입자가_없으면_일반이든_불리한_변경이든_오늘_시행하고_운영_고지는_안내_기간이_없다() throws Exception {
    publishAdverse("이용약관", today(0), "불리한 변경", "본문 2").andExpect(status().isCreated());
    publishApproved("개인정보 처리방침", today(0), "일반", "본문 2").andExpect(status().isCreated());
    customer();
    publishApproved("운영 고지", today(0), "운영 고지", "운영: 운영자").andExpect(status().isCreated());
    // 가입자가 생긴 뒤에는 같은 종류도 안내 기간을 지킨다
    publishApproved("이용약관", today(0), "다시", "본문 3").andExpect(status().isUnprocessableContent());
  }
}
