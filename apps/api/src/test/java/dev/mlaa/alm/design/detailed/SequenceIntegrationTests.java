package dev.mlaa.alm.design.detailed;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.DriverManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 시퀀스 — 참여자 · 메시지 · 조각 줄을 한 번에 저장하고, 줄 검사 · 판 올림 · 감사 · 권한이 지켜지는지 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class SequenceIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private Cookie viewer;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "설계 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"설계 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, viewer, Seeds.VIEWER_ROLE, project);
  }

  private String body(String kind, String title, String values) {
    return "{\"kind\":\"%s\",\"title\":\"%s\",\"field_values\":{%s}}"
        .formatted(kind, title, values);
  }

  private String create(String kind, String title, String values) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        body(kind, title, values),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private void rejected(String kind, String title, String values) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records", body(kind, title, values), admin))
        .andExpect(status().isUnprocessableContent());
  }

  private JsonNode record(String id) throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/records/" + id).cookie(admin)).andExpect(status().isOk()));
  }

  private static String message(String no, String from, String to, String text) {
    return "{\"sqm.no\":\"%s\",\"sqm.from\":\"%s\",\"sqm.to\":\"%s\",\"sqm.text\":\"%s\",\"sqm.sync\":true,\"sqm.reply\":false}"
        .formatted(no, from, to, text);
  }

  private static String fragment(String no, String first, String last) {
    return "{\"sqf.no\":\"%s\",\"sqf.kind\":\"선택\",\"sqf.first\":\"%s\",\"sqf.last\":\"%s\"}"
        .formatted(no, first, last);
  }

  private static String values(String a, String b, String messages, String fragments) {
    return "\"sqp_lines\":[{\"sqp.no\":\"1\",\"sqp.el\":\"%s\"},{\"sqp.no\":\"2\",\"sqp.el\":\"%s\"}],"
            .formatted(a, b)
        + "\"sqm_lines\":["
        + messages
        + "],\"sqf_lines\":["
        + fragments
        + "]";
  }

  private String element(String name, String kind) throws Exception {
    return create("아키텍처 요소", name, "\"ael.kind\":\"%s\",\"ael.phase\":\"목표\"".formatted(kind));
  }

  private long auditCount(String id) throws Exception {
    try (var connection =
            DriverManager.getConnection(
                postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        var rows =
            connection
                .createStatement()
                .executeQuery(
                    "select count(*) from mlaa.audit_log where decision = '허용' and target_id = '"
                        + id
                        + "'")) {
      rows.next();
      return rows.getLong(1);
    }
  }

  @Test
  void 참여자_메시지_조각을_한_번에_저장하고_차례를_바꾸면_판이_오른다() throws Exception {
    String person = element("고객", "사람");
    String api = element("주문 서버", "컨테이너");
    String lines = message("1", "1", "2", "주문한다") + "," + message("2", "2", "1", "결과를 알린다");
    String id = create("시퀀스", "주문 흐름", values(person, api, lines, fragment("1", "1", "2")));

    JsonNode made = record(id);
    assertThat(made.path("no").asString()).isEqualTo("SEQ-0001");
    JsonNode stored = made.path("field_values");
    assertThat(stored.path("sqp_lines").size()).isEqualTo(2);
    assertThat(stored.path("sqm_lines").size()).isEqualTo(2);
    assertThat(stored.path("sqf_lines").get(0).path("sqf.last").asString()).isEqualTo("2");
    long before = auditCount(id);
    assertThat(before).isEqualTo(1);

    // 두 메시지의 차례를 바꾼다 — 줄 ID는 그대로, 순번만 다시 매긴다
    JsonNode first = stored.path("sqm_lines").get(0);
    JsonNode second = stored.path("sqm_lines").get(1);
    String swapped =
        message("1", "2", "1", "결과를 알린다")
                .replace("{", "{\"line_id\":" + second.path("line_id").asInt() + ",")
            + ","
            + message("2", "1", "2", "주문한다")
                .replace("{", "{\"line_id\":" + first.path("line_id").asInt() + ",");
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                "{\"base_version\":1,\"title\":\"주문 흐름\",\"field_values\":{%s}}"
                    .formatted(values(person, api, swapped, "")),
                admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(2));
    assertThat(auditCount(id)).isEqualTo(before + 1);

    JsonNode summary =
        flows.body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/detailed-design/summary").cookie(admin))
                .andExpect(status().isOk()));
    assertThat(summary.path("sequences").asInt()).isEqualTo(1);
  }

  @Test
  void 메시지가_없거나_가리킴이_어긋나거나_조각이_걸치면_막는다() throws Exception {
    String person = element("고객", "사람");
    String api = element("주문 서버", "컨테이너");
    String module = element("주문 모듈", "대상 시스템");
    String three =
        message("1", "1", "2", "a")
            + ","
            + message("2", "2", "1", "b")
            + ","
            + message("3", "1", "2", "c");

    rejected("시퀀스", "메시지 없음", values(person, api, "", ""));
    rejected("시퀀스", "없는 참여자", values(person, api, message("1", "1", "3", "a"), ""));
    rejected("시퀀스", "숫자가 아닌 순번", values(person, api, message("가", "1", "2", "a"), ""));
    rejected("시퀀스", "참여자가 못 되는 요소", values(person, module, three, ""));
    rejected("시퀀스", "처음이 끝보다 뒤", values(person, api, three, fragment("1", "2", "1")));
    rejected(
        "시퀀스",
        "걸치는 조각",
        values(person, api, three, fragment("1", "1", "2") + "," + fragment("2", "2", "3")));
    rejected(
        "시퀀스",
        "API가 아닌 기록",
        values(
            person,
            api,
            message("1", "1", "2", "a").replace("{", "{\"sqm.api\":\"" + person + "\","),
            ""));
    // 안에 든 조각은 받는다
    create(
        "시퀀스",
        "안에 든 조각",
        values(person, api, three, fragment("1", "1", "3") + "," + fragment("2", "2", "2")));
  }

  @Test
  void 쓰기_권한이_없는_계정은_거절된다() throws Exception {
    String person = element("고객", "사람");
    String api = element("주문 서버", "컨테이너");
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                body("시퀀스", "x", values(person, api, message("1", "1", "2", "a"), "")),
                viewer))
        .andExpect(status().isForbidden());
  }
}
