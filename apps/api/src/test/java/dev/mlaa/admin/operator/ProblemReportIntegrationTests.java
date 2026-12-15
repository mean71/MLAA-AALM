package dev.mlaa.admin.operator;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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
import java.sql.SQLException;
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
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 제품 안 문제 보고 — 로그인한 사람이 보내면 그 사람의 조직 줄로 쌓이고, 서비스 관리자 계정 + 범위가 서비스인 역할 할당으로만 접수 목록을 보고 처리 상태를 바꾼다.
 * 하루 한도 · 길이 · 비밀값 모양 · 같은 요청 번호 한 번 · 다른 계정 종류에는 없는 주소와 같은 답 · 상태 바꿈의 조직 밖 사건을 본다.
 *
 * <p>시험마다 DB를 비우고 설치 명령으로 운영 조직 · 첫 서비스 관리자를 만든 뒤 가입 문을 열어 고객 조직의 소유자를 가입시킨다. 하루 한도는 이 시험에서만 3이다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@TestPropertySource(
    properties = {
      "mlaa.test.context=problem-report",
      "mlaa.operator.report.per-account-day=3",
      "mlaa.operator.report.service-version=시험판"
    })
class ProblemReportIntegrationTests {

  private static final String SUBMIT = "/api/v1/reports";
  private static final String LIST = "/api/v1/ops/reports";
  private static final String STATUS = "/api/v1/ops/reports/status";
  private static final Pattern LINK = Pattern.compile("/activate#(\\S+)");

  @Autowired OperatorBootstrapService bootstrap;
  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private Cookie owner;

  @BeforeEach
  void serviceAdminAndCustomer() throws Exception {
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
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    owner = flows.ownerSession("owner@example.test", "고객 조직");
  }

  // ---------------------------------------------------------------- 도우미

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private static String json(UUID id, String title, String body, @Nullable String page) {
    return "{\"request_id\":\""
        + id
        + "\",\"title\":\""
        + title
        + "\",\"body\":\""
        + body
        + "\""
        + (page == null ? "" : ",\"page\":\"" + page + "\"")
        + ",\"web_version\":\"화면판\",\"region\":\"ko-KR\"}";
  }

  private ResultActions submit(
      @Nullable Cookie session, UUID id, String title, String body, @Nullable String page)
      throws Exception {
    return mvc.perform(
        flows
            .write(SUBMIT, json(id, title, body, page), session)
            .header(HttpHeaders.USER_AGENT, "시험 브라우저"));
  }

  private UUID sent(Cookie session, String title) throws Exception {
    UUID id = UUID.randomUUID();
    submit(session, id, title, "저장이 되지 않습니다", "/projects").andExpect(status().isCreated());
    return id;
  }

  private ResultActions change(Cookie session, String status, UUID... ids) throws Exception {
    StringBuilder list = new StringBuilder();
    for (UUID id : ids) {
      list.append(list.isEmpty() ? "" : ",").append('"').append(id).append('"');
    }
    return mvc.perform(
        flows.write(STATUS, "{\"ids\":[" + list + "],\"status\":\"" + status + "\"}", session));
  }

  // ---------------------------------------------------------------- 보내기

  @Test
  void 보낸_문제_보고는_접수됨으로_쌓이고_서비스_관리의_접수_목록에_보인다() throws Exception {
    UUID id = UUID.randomUUID();
    submit(owner, id, "저장 단추가 눌리지 않음", "요구를 고치고 저장을 누르면 반응이 없습니다", "/projects?tab=req")
        .andExpect(status().isCreated())
        .andExpect(responseSchema("post", SUBMIT, 201))
        .andExpect(jsonPath("$.id").value(id.toString()))
        .andExpect(jsonPath("$.status").value("접수됨"));

    assertThat(
            count(
                "select count(*) from mlaa.problem_report r join mlaa.account a on a.id = r.reporter_id"
                    + " where r.id = '"
                    + id
                    + "' and r.org_id = a.org_id and a.kind = '소유자' and r.kind = '일반 문의'"
                    + " and r.channel = '계정' and r.status = '접수됨' and r.svc_ver = '시험판'"
                    + " and r.web_ver = '화면판' and r.browser = '시험 브라우저' and r.region = 'ko-KR'"
                    + " and r.text = '요구를 고치고 저장을 누르면 반응이 없습니다' || chr(10) || chr(10)"
                    + " || '보던 화면: /projects?tab=req'"))
        .isEqualTo(1);

    mvc.perform(get(LIST).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema(LIST))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(id.toString()))
        .andExpect(jsonPath("$.items[0].title").value("저장 단추가 눌리지 않음"))
        .andExpect(jsonPath("$.items[0].kind").value("일반 문의"))
        .andExpect(jsonPath("$.items[0].status").value("접수됨"))
        .andExpect(jsonPath("$.items[0].service_version").value("시험판"))
        .andExpect(jsonPath("$.items[0].reporter_name").exists())
        .andExpect(jsonPath("$.counts.length()").value(4))
        .andExpect(jsonPath("$.counts[0].status").value("접수됨"))
        .andExpect(jsonPath("$.counts[0].total").value(1))
        .andExpect(jsonPath("$.counts[3].total").value(0));
  }

  @Test
  void 같은_요청_번호로_다시_보내면_처음_것과_같은_답이고_새_줄도_한도_셈도_없다() throws Exception {
    UUID id = UUID.randomUUID();
    MvcResult first =
        submit(owner, id, "제목", "내용", null).andExpect(status().isCreated()).andReturn();
    MvcResult again =
        submit(owner, id, "제목", "내용", null).andExpect(status().isCreated()).andReturn();
    JsonNode a = flows.body(mvc.perform(get(LIST).cookie(admin)).andExpect(status().isOk()));
    assertThat(a.path("total").asLong()).isEqualTo(1);
    assertThat(again.getResponse().getContentAsString())
        .isEqualTo(first.getResponse().getContentAsString());
    assertThat(
            count(
                "select coalesce(sum(hits), 0) from mlaa.rate_counter where bucket = '문제 보고 보내기(계정)'"))
        .isEqualTo(1);
  }

  @Test
  void 하루_한도를_넘으면_429와_다시_보낼_수_있을_때까지_남은_초를_준다() throws Exception {
    for (int i = 0; i < 3; i++) {
      sent(owner, "보고 " + i);
    }
    MvcResult over =
        submit(owner, UUID.randomUUID(), "넷째", "내용", null)
            .andExpect(status().isTooManyRequests())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/rate_limited"))
            .andReturn();
    long wait = Long.parseLong(over.getResponse().getHeader(HttpHeaders.RETRY_AFTER));
    assertThat(wait).isBetween(1L, 86400L);
    assertThat(count("select count(*) from mlaa.problem_report")).isEqualTo(3);
    // 계정 값은 저장하지 않고 해시로만 센다
    assertThat(
            count(
                "select count(*) from mlaa.rate_counter where bucket = '문제 보고 보내기(계정)'"
                    + " and octet_length(key_hash) = 32"))
        .isEqualTo(1);
  }

  @Test
  void 비밀값_모양_길이_화면_주소의_꼴이_맞지_않으면_받지_않는다() throws Exception {
    submit(owner, UUID.randomUUID(), "제목", "토큰은 sk-abcdefghijklmnopqrstuvwx 입니다", null)
        .andExpect(status().isUnprocessableContent());
    submit(owner, UUID.randomUUID(), "가".repeat(501), "내용", null)
        .andExpect(status().isUnprocessableContent());
    submit(owner, UUID.randomUUID(), "제목", "가".repeat(19990), "/projects/아주-긴-주소")
        .andExpect(status().isUnprocessableContent());
    submit(owner, UUID.randomUUID(), "제목", "내용", "https://example.test/x")
        .andExpect(status().isUnprocessableContent());
    submit(owner, UUID.randomUUID(), "제목", "내용", "/recovery/report#code")
        .andExpect(status().isUnprocessableContent());
    submit(owner, UUID.randomUUID(), " ", "내용", null).andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.problem_report")).isZero();
    assertThat(count("select count(*) from mlaa.rate_counter where bucket = '문제 보고 보내기(계정)'"))
        .isZero();
  }

  @Test
  void 개선_의견도_같은_길로_쌓이고_없는_종류는_받지_않는다() throws Exception {
    UUID id = UUID.randomUUID();
    String idea =
        "{\"request_id\":\""
            + id
            + "\",\"kind\":\"개선 의견\",\"title\":\"표를 내려받고 싶음\",\"body\":\"목록을 파일로\"}";
    mvc.perform(flows.write(SUBMIT, idea, owner))
        .andExpect(status().isCreated())
        .andExpect(responseSchema("post", SUBMIT, 201));
    mvc.perform(
            flows.write(
                SUBMIT,
                idea.replace(id.toString(), UUID.randomUUID().toString()).replace("개선 의견", "조직 폐쇄"),
                owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.problem_report where kind = '개선 의견'")).isEqualTo(1);
    mvc.perform(get(LIST).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema(LIST))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].kind").value("개선 의견"));
  }

  @Test
  void 로그인하지_않으면_보내지_못한다() throws Exception {
    submit(null, UUID.randomUUID(), "제목", "내용", null).andExpect(status().isUnauthorized());
    assertThat(count("select count(*) from mlaa.problem_report")).isZero();
  }

  // ---------------------------------------------------------------- 접수 목록 · 처리 상태

  @Test
  void 서비스_관리자가_아닌_계정에는_접수_목록과_상태_바꾸기가_없는_주소와_같다() throws Exception {
    UUID id = sent(owner, "보고");
    mvc.perform(get(LIST).cookie(owner)).andExpect(status().isNotFound());
    change(owner, "닫힘", id).andExpect(status().isNotFound());
    mvc.perform(get(LIST)).andExpect(status().isUnauthorized());
    assertThat(count("select count(*) from mlaa.problem_report where status = '접수됨'")).isEqualTo(1);
  }

  @Test
  void 접수_함수는_서비스_범위_할당이_없는_계정이_부르면_거절한다() {
    assertThatThrownBy(() ->
            count(
                "select count(*) from mlaa.problem_report_page('"
                    + UUID.randomUUID()
                    + "', null, 10, 0)"))
        .isInstanceOf(SQLException.class)
        .extracting(e -> ((SQLException) e).getSQLState())
        .isEqualTo("MLA01");
  }

  @Test
  void 여러_조직의_보고를_한_번에_바꾸면_바뀐_것마다_조직_밖_사건이_남는다() throws Exception {
    Cookie other = flows.ownerSession("other@example.test", "다른 조직");
    UUID first = sent(owner, "첫째 조직의 보고");
    UUID second = sent(other, "둘째 조직의 보고");
    UUID missing = UUID.randomUUID();

    change(admin, "확인 중", first, second, missing)
        .andExpect(status().isOk())
        .andExpect(responseSchema("post", STATUS, 200))
        .andExpect(jsonPath("$.status").value("확인 중"))
        .andExpect(jsonPath("$.changed.length()").value(2))
        .andExpect(jsonPath("$.unchanged").value(1));
    assertThat(count("select count(*) from mlaa.problem_report where status = '확인 중'"))
        .isEqualTo(2);
    assertThat(
            count(
                "select count(*) from mlaa.outside_event e join mlaa.problem_report r on r.id = e.target"
                    + " where e.kind = '문제 보고 상태 바꿈' and e.action_id = 'P-OP-REPORT-HANDLE'"
                    + " and e.op_id is not null and e.reason = '접수됨 → 확인 중'"))
        .isEqualTo(2);

    // 이미 그 상태인 줄은 바꾸지 않고 사건도 남기지 않는다
    change(admin, "확인 중", first)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.changed.length()").value(0))
        .andExpect(jsonPath("$.unchanged").value(1));
    change(admin, "닫힘", second).andExpect(status().isOk());
    assertThat(count("select count(*) from mlaa.outside_event where kind = '문제 보고 상태 바꿈'"))
        .isEqualTo(3);

    mvc.perform(get(LIST).param("filter", "status:열린 것").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema(LIST))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].id").value(first.toString()))
        .andExpect(jsonPath("$.counts[1].total").value(1))
        .andExpect(jsonPath("$.counts[3].total").value(1));
    mvc.perform(get(LIST).param("filter", "status:닫힘").param("size", "25").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].title").value("둘째 조직의 보고"));

    change(admin, "보는 중", first).andExpect(status().isUnprocessableContent());
    mvc.perform(get(LIST).param("filter", "status:없는 값").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(LIST).param("size", "7").cookie(admin))
        .andExpect(status().isUnprocessableContent());
  }
}
