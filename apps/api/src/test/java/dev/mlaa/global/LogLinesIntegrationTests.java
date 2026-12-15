package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.LogFields;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.LogLines;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import dev.mlaa.global.web.RequestContextFilter;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 서버 로그 줄 — 요청 한 줄 로그(메서드 · 경로 틀 · 상태 · 걸린 시간), 그 줄의 계정 · 조직 · 주체 종류, 요청이 끝나면 칸이 지워짐, 필터가 끊는 응답도 문제
 * 응답 모양, 500 로그에 DB 오류의 값이 실리지 않음.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class, ProblemProbeController.class})
@ExtendWith(OutputCaptureExtension.class)
class LogLinesIntegrationTests {

  private static final String UUID_SHAPE = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired TaskScheduler scheduler;

  private static JsonNode onlyAccessLine(CapturedOutput output) {
    List<JsonNode> lines = LogLines.accessLines(output.getAll());
    assertThat(lines).as("요청 한 줄 로그").hasSize(1);
    return lines.get(0);
  }

  @Test
  void 요청이_끝나면_메서드_경로_틀_상태_걸린_시간을_한_줄로_남긴다(CapturedOutput output) throws Exception {
    String requestId =
        mvc.perform(get("/probe/ok").with(user("someone")))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getHeader(RequestContextFilter.HEADER);

    JsonNode line = onlyAccessLine(output);
    System.err.println("요청 한 줄 로그 본보기: " + line);
    assertThat(LogLines.field(line, "log.level")).isEqualTo("INFO");
    assertThat(LogLines.field(line, LogFields.HTTP_METHOD)).isEqualTo("GET");
    assertThat(LogLines.field(line, LogFields.HTTP_ROUTE)).isEqualTo("/probe/ok");
    assertThat(LogLines.field(line, LogFields.HTTP_STATUS)).isEqualTo("200");
    assertThat(LogLines.field(line, LogFields.DURATION_MS)).matches("[0-9]+");
    assertThat(LogLines.field(line, LogFields.REQUEST_ID)).isEqualTo(requestId);
    assertThat(LogLines.field(line, LogFields.ACTOR_KIND)).isEqualTo(LogFields.ACTOR_NONE);
    // 서버 ID 값이 없으면 칸을 빈 글로 찍지 않고 아예 내지 않는다
    assertThat(LogLines.field(line, "service.name")).isNotBlank();
    assertThat(LogLines.field(line, "service.node.name")).isNull();
  }

  @Test
  void 경로의_값은_적지_않고_틀로_적는다(CapturedOutput output) throws Exception {
    String value = "item-value-" + UUID.randomUUID();
    mvc.perform(get("/probe/items/" + value + "?q=secret-query").with(user("someone")))
        .andExpect(status().isOk());

    JsonNode line = onlyAccessLine(output);
    assertThat(LogLines.field(line, LogFields.HTTP_ROUTE)).isEqualTo("/probe/items/{itemId}");
    assertThat(output.getAll()).doesNotContain(value).doesNotContain("secret-query");
  }

  @Test
  void 처리기에_닿기_전에_끝난_요청은_값_토막을_가린_경로로_적는다(CapturedOutput output) throws Exception {
    UUID id = UUID.randomUUID();
    mvc.perform(get("/api/v1/projects/" + id + "/members")).andExpect(status().isUnauthorized());

    JsonNode line = onlyAccessLine(output);
    assertThat(LogLines.field(line, LogFields.HTTP_ROUTE))
        .isEqualTo("/api/v1/projects/{값}/members");
    assertThat(LogLines.field(line, LogFields.HTTP_STATUS)).isEqualTo("401");
    assertThat(output.getAll()).doesNotContain(id.toString());
  }

  @Test
  void 상태_점검_경로는_남기지_않는다(CapturedOutput output) throws Exception {
    mvc.perform(get("/actuator/health")).andExpect(status().isOk());

    assertThat(LogLines.accessLines(output.getAll())).isEmpty();
  }

  @Test
  void 로그인한_요청의_줄에는_계정_조직_주체_종류가_있고_다음_요청에_새지_않는다(CapturedOutput output) throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    outbox.clear();
    PasskeyFlows flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("log-owner@example.test", "로그 시험 조직");
    JsonNode me =
        flows.body(mvc.perform(get("/api/v1/me").cookie(owner)).andExpect(status().isOk()));
    int before = LogLines.accessLines(output.getAll()).size();

    mvc.perform(get("/api/v1/me").cookie(owner)).andExpect(status().isOk());
    mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());

    List<JsonNode> lines = LogLines.accessLines(output.getAll());
    assertThat(lines).hasSize(before + 2);
    JsonNode signedIn = lines.get(before);
    JsonNode anonymous = lines.get(before + 1);
    System.err.println("로그인한 요청 한 줄 로그 본보기: " + signedIn);

    assertThat(LogLines.field(signedIn, LogFields.ACTOR_KIND)).isEqualTo(LogFields.ACTOR_HUMAN);
    assertThat(LogLines.field(signedIn, LogFields.ACCOUNT_ID)).matches(UUID_SHAPE);
    assertThat(LogLines.field(signedIn, LogFields.ORGANIZATION_ID)).matches(UUID_SHAPE);
    String accountId = me.path("account_id").asString();
    if (!accountId.isEmpty()) {
      assertThat(LogLines.field(signedIn, LogFields.ACCOUNT_ID)).isEqualTo(accountId);
    }

    assertThat(LogLines.field(anonymous, LogFields.ACTOR_KIND)).isEqualTo(LogFields.ACTOR_NONE);
    assertThat(LogLines.field(anonymous, LogFields.ACCOUNT_ID)).isNull();
    assertThat(LogLines.field(anonymous, LogFields.ORGANIZATION_ID)).isNull();
  }

  @Test
  void 사람_API에_온_접근_토큰은_401_문제_응답() throws Exception {
    mvc.perform(get("/api/v1/me").header("Authorization", "Bearer not-a-token"))
        .andExpect(status().isUnauthorized())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/unauthenticated"))
        .andExpect(jsonPath("$.status").value(401));
  }

  @Test
  void 예상_못_한_오류는_ERROR_한_줄로_남고_예외_종류가_실린다(CapturedOutput output) throws Exception {
    mvc.perform(get("/probe/boom").with(user("someone")))
        .andExpect(status().isInternalServerError());

    JsonNode error =
        LogLines.parse(output.getAll()).stream()
            .filter(line -> "ERROR".equals(LogLines.field(line, "log.level")))
            .findFirst()
            .orElseThrow();
    assertThat(LogLines.field(error, LogFields.ERROR_CLASS))
        .isEqualTo(IllegalStateException.class.getName());
    assertThat(LogLines.field(error, LogFields.REQUEST_ID)).matches(UUID_SHAPE);
  }

  @Test
  void DB_밖_예외의_글도_로그에_싣지_않고_종류와_스택_자리는_남긴다(CapturedOutput output) throws Exception {
    mvc.perform(get("/probe/boom").with(user("someone")))
        .andExpect(status().isInternalServerError());

    List<JsonNode> lines = LogLines.parse(output.getAll());
    assertThat(lines)
        .as("서버 로그 줄 어디에도 예외의 글이 없다")
        .noneSatisfy(
            line -> assertThat(line.toString()).contains(ProblemProbeController.BOOM_TEXT));
    JsonNode error =
        lines.stream()
            .filter(line -> "ERROR".equals(LogLines.field(line, "log.level")))
            .findFirst()
            .orElseThrow();
    assertThat(LogLines.field(error, "error.stack_trace"))
        .contains(IllegalStateException.class.getName() + " (글 가림)")
        .contains("ProblemProbeController.boom");
  }

  @Test
  void 주기_일은_돌_때마다_새_요청_번호와_서버_주체로_로그를_남긴다() throws Exception {
    List<Map<String, String>> runs = new CopyOnWriteArrayList<>();
    CountDownLatch twice = new CountDownLatch(2);
    ScheduledFuture<?> job =
        scheduler.scheduleWithFixedDelay(
            () -> {
              Map<String, String> fields = MDC.getCopyOfContextMap();
              runs.add(fields == null ? Map.of() : fields);
              twice.countDown();
            },
            Duration.ofMillis(20));
    try {
      assertThat(twice.await(10, TimeUnit.SECONDS)).as("두 번 돎").isTrue();
    } finally {
      job.cancel(false);
    }

    Map<String, String> first = runs.get(0);
    Map<String, String> second = runs.get(1);
    assertThat(first.get(LogFields.REQUEST_ID)).matches(UUID_SHAPE);
    assertThat(second.get(LogFields.REQUEST_ID))
        .matches(UUID_SHAPE)
        .isNotEqualTo(first.get(LogFields.REQUEST_ID));
    assertThat(first.get(LogFields.ACTOR_KIND)).isEqualTo(LogFields.ACTOR_SERVER);
    assertThat(first).doesNotContainKeys(LogFields.ACCOUNT_ID, LogFields.ORGANIZATION_ID);
  }

  @Test
  void DB_오류로_난_500의_로그에_넣은_값이_실리지_않는다(CapturedOutput output) throws Exception {
    mvc.perform(get("/probe/duplicate").with(user("someone")))
        .andExpect(status().isInternalServerError());

    assertThat(output.getAll())
        .as("DB 오류 글의 값(유일 칸에 넣은 이메일)")
        .doesNotContain(ProblemProbeController.DUPLICATE_EMAIL);
    JsonNode error =
        LogLines.parse(output.getAll()).stream()
            .filter(line -> "ERROR".equals(LogLines.field(line, "log.level")))
            .findFirst()
            .orElseThrow();
    System.err.println("500 로그 본보기: " + error);
    assertThat(LogLines.field(error, LogFields.SQL_STATE)).isEqualTo("23505");
    assertThat(LogLines.field(error, LogFields.ERROR_CLASS)).isNotBlank();
  }
}
