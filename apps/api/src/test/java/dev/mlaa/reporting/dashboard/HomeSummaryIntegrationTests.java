package dev.mlaa.reporting.dashboard;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 홈 요약 — 볼 수 있는 프로젝트만, 각 목록 화면의 수와 같게, 처리할 수 있는 것만 내 몫으로. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class HomeSummaryIntegrationTests {

  private static final String PATH = "/api/v1/me/home-summary";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie viewer;
  private Cookie stranger;
  private Cookie otherOwner;
  private String a;
  private String b;
  private String member;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    a = project(admin, "가 프로젝트");
    b = project(admin, "나 프로젝트");
    // 승인자 역할은 가 프로젝트에만 — 나 프로젝트에서는 admin이 승인할 수 없다
    flows.grantApprover(postgres, admin, a);
    viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(admin, viewer, Seeds.VIEWER_ROLE, a);
    stranger = flows.workSession(owner, "stranger@example.test", Seeds.MEMBER_ROLE);
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'admin@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
    // 가: 작업 넷(차단 · 진행 중 · 완료 · 아무 값 없음 = 다음 예정), 결정 제안 하나(주인이 올림), 열린 변경 요청 하나(주인이 올림)
    work(owner, a, "차단된 작업", "차단");
    work(owner, a, "하는 중인 작업", "진행 중");
    work(owner, a, "끝난 작업", "완료");
    work(owner, a, "다음 작업", null);
    decision(owner, a, "한 서버로 시작");
    String requirement = requirement(owner, a, "패스키로 로그인한다");
    propose(owner, a, requirement);
    // 나: 작업 하나, 결정 제안 하나
    work(owner, b, "나의 작업", "진행 중");
    decision(owner, b, "다른 결정");
    // 다른 조직 — 우리 조직에는 어디에도 보이지 않아야 한다
    otherOwner = flows.ownerSession("owner2@example.test", "다른 조직");
    String foreign = project(otherOwner, "남의 프로젝트");
    work(otherOwner, foreign, "남의 작업", "진행 중");
  }

  private String project(Cookie who, String name) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", who))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private int order = 0;

  private void work(Cookie who, String project, String title, String status) throws Exception {
    String values =
        "{\"wbs.name\":\"%s\",\"wbs.done\":\"끝났다고 볼 기준\",\"wbs.level\":\"작업 패키지\",\"wbs.order\":%d%s}"
            .formatted(title, ++order, status == null ? "" : ",\"wbs.status\":\"" + status + "\"");
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                "{\"kind\":\"WBS 요소\",\"title\":\"%s\",\"field_values\":%s}"
                    .formatted(title, values),
                who))
        .andExpect(status().isCreated());
  }

  private void decision(Cookie who, String project, String title) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                """
                {"kind":"결정","title":"%s","field_values":{"dec.date":"2026-12-08","dec.owner":"%s"}}
                """
                    .formatted(title, member),
                who))
        .andExpect(status().isCreated());
  }

  private String requirement(Cookie who, String project, String title) throws Exception {
    String area = flows.functionArea(who, project);
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보","req.group":"%s","req.order":1}}
                        """
                            .formatted(title, area),
                        who))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private void propose(Cookie who, String project, String record) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/change-requests",
                """
                {"reason":"문구를 다듬는다","targets":[{"target_id":"%s","seen_ver":1,"changes":[{"path":{"field":"title"},"new_value":"다듬은 제목"}]}]}
                """
                    .formatted(record),
                who))
        .andExpect(status().isCreated());
  }

  private JsonNode summary(Cookie who) throws Exception {
    return flows.body(
        mvc.perform(get(PATH).cookie(who))
            .andExpect(status().isOk())
            .andExpect(responseSchema(PATH)));
  }

  private static JsonNode row(JsonNode summary, String name) {
    for (JsonNode item : summary.path("items")) {
      if (item.path("name").asString().equals(name)) {
        return item;
      }
    }
    throw new AssertionError("프로젝트 줄이 없다: " + name);
  }

  private int listTotal(Cookie who, String url) throws Exception {
    return flows
        .body(mvc.perform(get(url).cookie(who)).andExpect(status().isOk()))
        .path("total")
        .asInt();
  }

  @Test
  void 볼_수_있는_프로젝트만_이름_순으로_온다_다른_조직은_없다() throws Exception {
    JsonNode result = summary(admin);
    assertThat(result.path("total").asInt()).isEqualTo(2);
    assertThat(result.path("items").size()).isEqualTo(2);
    assertThat(result.path("items").get(0).path("name").asString()).isEqualTo("가 프로젝트");
    assertThat(result.toString()).doesNotContain("남의 프로젝트").doesNotContain("남의 작업");
    // 합계는 볼 수 있는 모든 프로젝트의 합
    assertThat(result.path("totals").path("work_counts").path("진행 중").asInt()).isEqualTo(2);
  }

  @Test
  void 프로젝트_범위로만_받은_사람은_그_프로젝트만_본다() throws Exception {
    JsonNode result = summary(viewer);
    assertThat(result.path("total").asInt()).isEqualTo(1);
    assertThat(result.path("items").get(0).path("name").asString()).isEqualTo("가 프로젝트");
    assertThat(result.toString()).doesNotContain("나 프로젝트");
    // 보기만 하는 사람은 처리할 것이 없다 — 열린 일의 수는 보이되 내 몫은 0
    assertThat(result.path("pending").path("total").asInt()).isZero();
    assertThat(row(result, "가 프로젝트").path("open").path("변경 요청").path("total").asInt()).isEqualTo(1);
    assertThat(row(result, "가 프로젝트").path("open").path("변경 요청").path("mine").asInt()).isZero();
  }

  @Test
  void 아무것도_받지_못한_사람은_빈_홈을_본다_수는_0이_아니라_줄이_없다() throws Exception {
    JsonNode result = summary(stranger);
    assertThat(result.path("total").asInt()).isZero();
    assertThat(result.path("items").size()).isZero();
    assertThat(result.path("pending").path("total").asInt()).isZero();
    assertThat(result.path("pending").path("items").size()).isZero();
    assertThat(result.toString()).doesNotContain("프로젝트");
  }

  @Test
  void 다른_조직의_소유자는_자기_프로젝트만_본다() throws Exception {
    JsonNode result = summary(otherOwner);
    assertThat(result.path("total").asInt()).isEqualTo(1);
    assertThat(result.path("items").get(0).path("name").asString()).isEqualTo("남의 프로젝트");
    assertThat(result.toString()).doesNotContain("가 프로젝트").doesNotContain("나 프로젝트");
  }

  @Test
  void 수는_각_목록_화면의_수와_같다() throws Exception {
    JsonNode result = summary(admin);
    for (var entry : java.util.Map.of("가 프로젝트", a, "나 프로젝트", b).entrySet()) {
      JsonNode project = row(result, entry.getKey());
      String id = entry.getValue();
      for (String status : new String[] {"차단", "진행 중", "완료", "다음 예정", "준비 안 됨"}) {
        assertThat(project.path("work_counts").path(status).asInt())
            .as("%s 작업 %s", entry.getKey(), status)
            .isEqualTo(
                listTotal(
                    admin,
                    "/api/v1/projects/"
                        + id
                        + "/work-items?filter=status:eq:"
                        + status
                        + "&size=25"));
      }
      assertThat(project.path("open").path("변경 요청").path("total").asInt())
          .isEqualTo(
              listTotal(admin, "/api/v1/projects/" + id + "/change-requests?status=열림&size=25"));
      assertThat(project.path("open").path("재확인 대상").path("total").asInt())
          .isEqualTo(listTotal(admin, "/api/v1/projects/" + id + "/recheck-targets?size=25"));
      assertThat(project.path("open").path("결정 제안").path("total").asInt())
          .isEqualTo(
              listTotal(
                  admin, "/api/v1/projects/" + id + "/decisions?filter=dec.status:eq:제안&size=25"));
    }
    assertThat(row(result, "가 프로젝트").path("work_counts").path("차단").asInt()).isEqualTo(1);
    assertThat(row(result, "가 프로젝트").path("work_counts").path("다음 예정").asInt()).isEqualTo(1);
  }

  @Test
  void 내가_처리할_것은_처리_행위가_있는_프로젝트의_열린_일만이다() throws Exception {
    JsonNode result = summary(admin);
    // 가 프로젝트에서는 승인자 — 결정 제안 1 · 열린 변경 요청 1(주인이 올림). 나 프로젝트에서는 승인할 수 없다
    JsonNode first = row(result, "가 프로젝트").path("open");
    assertThat(first.path("결정 제안").path("mine").asInt()).isEqualTo(1);
    assertThat(first.path("변경 요청").path("mine").asInt()).isEqualTo(1);
    JsonNode second = row(result, "나 프로젝트").path("open");
    assertThat(second.path("결정 제안").path("total").asInt()).isEqualTo(1);
    assertThat(second.path("결정 제안").path("mine").asInt()).isZero();
    assertThat(result.path("pending").path("total").asInt()).isEqualTo(2);
    JsonNode items = result.path("pending").path("items");
    assertThat(items.size()).isEqualTo(2);
    for (JsonNode item : items) {
      assertThat(item.path("project_name").asString()).isEqualTo("가 프로젝트");
    }
    // 묵은 기간은 모든 칸이 있고 합이 내 몫과 같다
    JsonNode ages = result.path("pending").path("ages");
    assertThat(
            ages.path("오늘").asInt()
                + ages.path("1~3일").asInt()
                + ages.path("4~7일").asInt()
                + ages.path("7일 넘음").asInt())
        .isEqualTo(2);
    assertThat(ages.path("오늘").asInt()).isEqualTo(2);
  }

  @Test
  void 쪽을_나누면_프로젝트_줄만_나뉘고_합계는_그대로다() throws Exception {
    JsonNode result =
        flows.body(
            mvc.perform(get(PATH + "?size=25&page=2").cookie(admin))
                .andExpect(status().isOk())
                .andExpect(responseSchema(PATH)));
    assertThat(result.path("total").asInt()).isEqualTo(2);
    assertThat(result.path("items").size()).isZero();
    assertThat(result.path("totals").path("work_counts").path("진행 중").asInt()).isEqualTo(2);
  }

  @Test
  void 쓸_수_없는_쪽_크기와_로그인_없음은_거절한다() throws Exception {
    mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
  }
}
