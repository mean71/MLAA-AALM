package dev.mlaa.alm.design.architecture;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.Ids;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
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
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 기술 스택 — 기술 선택은 요소 종류 「기술」인 아키텍처 요소다. 저장 검사(선택 상태 · 해당 없음의 까닭 · 항목표의 번호 · 다른 종류에는 받지 않음 · 빈 버전은
 * 저장)와 꼭 적는 항목의 셈, 쓰이는 요소 · 근거 결정 · 올라가는 컨테이너를 본다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class TechStackIntegrationTests {

  private static final String STACK = "/api/v1/projects/{project_id}/architecture/stack";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private String project;
  private String member;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "설계 조직");
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"설계 프로젝트\"}", owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'owner@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
  }

  private ResultActions create(UUID id, String kind, String title, String values) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records:batch",
            """
            {"mode":"전부 아니면 없음","items":[{"op":"만들기","client_key":"%s","record_id":"%s",
             "kind":"%s","title":"%s","field_values":{%s}}]}
            """
                .formatted(id, id, kind, title, values),
            owner));
  }

  private UUID element(String title, String kind, String extra) throws Exception {
    UUID id = Ids.next();
    create(
            id,
            "아키텍처 요소",
            title,
            "\"ael.kind\":\"%s\",\"ael.phase\":\"목표\"%s".formatted(kind, extra))
        .andExpect(status().isCreated());
    return id;
  }

  private UUID tech(String title, String item, String state, String extra) throws Exception {
    return element(
        title,
        "기술",
        ",\"ael.std_item\":\"%s\",\"ael.sel_state\":\"%s\"%s".formatted(item, state, extra));
  }

  private void rejected(String kind, String extra, String key) throws Exception {
    var result =
        create(
            Ids.next(),
            "아키텍처 요소",
            "거부",
            "\"ael.kind\":\"%s\",\"ael.phase\":\"목표\"%s".formatted(kind, extra));
    assertThat(result.andReturn().getResponse().getStatus()).isEqualTo(422);
    assertThat(result.andReturn().getResponse().getContentAsString()).contains(key);
  }

  private JsonNode stack() throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/projects/" + project + "/architecture/stack").cookie(owner))
            .andExpect(status().isOk())
            .andExpect(responseSchema(STACK)));
  }

  private void link(UUID from, UUID to, String kind) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"%s\"}"
                    .formatted(from, to, kind),
                owner))
        .andExpect(status().isCreated());
  }

  private static JsonNode item(JsonNode stack, String id) {
    for (JsonNode group : stack.path("groups")) {
      for (JsonNode item : group.path("items")) {
        if (item.path("id").asString().equals(id)) {
          return item;
        }
      }
    }
    throw new AssertionError("항목 없음 " + id);
  }

  private static int count(JsonNode stack, String key) {
    return stack.path("counts").path(key).asInt();
  }

  @Test
  void 기술_선택의_칸은_종류에_맞게만_받는다() throws Exception {
    rejected("기술", "", "ael.sel_state");
    rejected("기술", ",\"ael.sel_state\":\"해당 없음\"", "ael.na_reason");
    rejected("기술", ",\"ael.sel_state\":\"정함\",\"ael.std_item\":\"없는-항목\"", "ael.std_item");
    UUID person = element("사용자", "사람", "");
    rejected("기술", ",\"ael.sel_state\":\"미정\",\"ael.parent\":\"" + person + "\"", "ael.parent");
    rejected("컨테이너", ",\"ael.tech_ver\":\"1\"", "ael.tech_ver");
    // 미정이면 버전 없이 두고 「버전 필요」로 세지 않는다
    tech("언어", "b-lang", "미정", "");
    assertThat(count(stack(), "version_missing")).isZero();
    // 버전을 적는 항목은 버전이 비어도 저장되고 「버전 필요」로 센다
    element("API", "컨테이너", ",\"ael.ckind\":\"서버 앱\"");
    tech("Java", "b-lang", "정함", "");
    JsonNode body = stack();
    assertThat(count(body, "version_missing")).isEqualTo(1);
    assertThat(item(body, "b-lang").path("state").asString()).isEqualTo("채움");
  }

  @Test
  void 꼭_적는_항목은_앱_종류와_따라오는_규칙으로_센다() throws Exception {
    JsonNode empty = stack();
    int required = count(empty, "required");
    assertThat(required).isPositive();
    assertThat(count(empty, "missing")).isEqualTo(required);
    assertThat(item(empty, "b-lang").path("visible").asBoolean()).isFalse();
    assertThat(item(empty, "i-reg").path("visible").asBoolean()).isFalse();

    element("API", "컨테이너", ",\"ael.ckind\":\"서버 앱\"");
    JsonNode server = stack();
    assertThat(item(server, "b-lang").path("state").asString()).isEqualTo("입력 필요");
    assertThat(count(server, "required")).isGreaterThan(required);

    tech("Git", "c-vcs", "정함", "");
    tech("저장소 없음", "c-repo", "해당 없음", ",\"ael.na_reason\":\"혼자 씀\"");
    tech("컨테이너 이미지", "i-pack", "정함", ",\"ael.tech_ver\":\"1\"");
    JsonNode filled = stack();
    assertThat(item(filled, "c-vcs").path("state").asString()).isEqualTo("채움");
    assertThat(item(filled, "c-repo").path("state").asString()).isEqualTo("해당 없음");
    assertThat(item(filled, "i-reg").path("required").asBoolean()).isTrue();
    assertThat(item(filled, "i-reg").path("followed_by").asString()).isNotBlank();
    assertThat(count(filled, "not_applicable")).isEqualTo(1);
    assertThat(count(filled, "required"))
        .isEqualTo(
            count(filled, "filled") + count(filled, "not_applicable") + count(filled, "missing"));
    assertThat(filled.path("selections").size()).isEqualTo(3);
  }

  @Test
  void 쓰이는_요소와_근거_결정과_올라가는_컨테이너를_함께_낸다() throws Exception {
    UUID app = element("API", "컨테이너", ",\"ael.ckind\":\"서버 앱\"");
    UUID node = element("서버", "배포 노드", "");
    UUID java =
        tech("Java", "b-lang", "정함", ",\"ael.tech_ver\":\"21\",\"ael.parent\":\"" + app + "\"");
    UUID decision = Ids.next();
    create(
            decision,
            "결정",
            "언어를 Java로",
            "\"dec.date\":\"2026-12-01\",\"dec.owner\":\"%s\",\"dec.options\":\"Kotlin\""
                .formatted(member))
        .andExpect(status().isCreated());
    link(app, java, "관련");
    link(node, app, "관련");
    link(java, decision, "근거");
    JsonNode body = stack();
    JsonNode selection = body.path("selections").get(0);
    assertThat(selection.path("app_id").asString()).isEqualTo(app.toString());
    assertThat(selection.path("used_by").size()).isEqualTo(1);
    assertThat(selection.path("used_by").get(0).path("title").asString()).isEqualTo("API");
    assertThat(selection.path("decisions").get(0).path("options").asString()).isEqualTo("Kotlin");
    assertThat(selection.path("decisions").get(0).path("endable").asBoolean()).isTrue();
    assertThat(body.path("placements").size()).isEqualTo(1);
    // 기술 선택은 컨테이너 뷰에 상자로 나오지 않는다
    JsonNode view =
        flows.body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/architecture/views/container")
                        .cookie(owner))
                .andExpect(status().isOk()));
    assertThat(view.path("elements").size()).isEqualTo(1);
  }
}
