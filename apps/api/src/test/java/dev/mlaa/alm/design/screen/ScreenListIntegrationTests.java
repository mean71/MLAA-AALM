package dev.mlaa.alm.design.screen;

import static dev.mlaa.alm.design.screen.ScreenDesignFixture.item;
import static dev.mlaa.alm.design.screen.ScreenDesignFixture.items;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 화면 목록 — 부모 · 상태 · 화면 설계서 유무 계산, 종류 · 상태 · 설계서 없음 · 찾기로 거름, 볼 권한 · 조직 경계 · 휴지통 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ScreenListIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private ScreenDesignFixture fx;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "화면 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"화면 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    fx = new ScreenDesignFixture(mvc, flows, project, admin);
  }

  /** 목록 한 쪽 — 조건은 이름 · 값 짝 */
  private JsonNode list(String... params) throws Exception {
    var request = get("/api/v1/projects/" + project + "/screens").cookie(admin);
    for (int i = 0; i + 1 < params.length; i += 2) request.param(params[i], params[i + 1]);
    return flows.body(mvc.perform(request).andExpect(status().isOk()));
  }

  private static JsonNode byId(JsonNode page, String id) {
    for (JsonNode row : page.path("items")) {
      if (row.path("id").asString().equals(id)) return row;
    }
    throw new AssertionError("줄 없음: " + id);
  }

  @Test
  void 화면마다_한_줄로_부모_상태_설계서_유무를_계산하고_조건으로_거른다() throws Exception {
    String list = fx.screen("화면 목록", null, "목록", 1);
    String detail = fx.screen("화면 상세", list, "상세", 1);
    fx.screen("본문", detail, "탭", 1);
    fx.design(detail, items(item("1", "머리", "영역", null)));

    JsonNode all = list();
    assertThat(all.path("total").asInt()).isEqualTo(3);
    assertThat(all.path("items")).hasSize(3);
    JsonNode second = byId(all, detail);
    assertThat(second.path("page_kind").asString()).isEqualTo("상세");
    assertThat(second.path("parent").path("id").asString()).isEqualTo(list);
    assertThat(second.path("parent").path("title").asString()).isEqualTo("화면 목록");
    assertThat(second.path("state").asString()).isEqualTo("초안");
    assertThat(second.path("design_record_id").isNull()).isFalse();
    JsonNode top = byId(all, list);
    assertThat(top.path("parent").isNull()).isTrue();
    assertThat(top.path("design_record_id").isNull()).isTrue();

    assertThat(list("page_kind", "탭").path("total").asInt()).isEqualTo(1);
    assertThat(list("only", "화면 설계서 없음").path("total").asInt()).isEqualTo(2);
    assertThat(list("state", "승인").path("total").asInt()).isZero();
    assertThat(list("state", "초안", "q", "상세").path("items").get(0).path("id").asString())
        .isEqualTo(detail);
    assertThat(list("sort", "title", "size", "25").path("items").get(0).path("title").asString())
        .isEqualTo("본문");
    mvc.perform(get("/api/v1/projects/" + project + "/screens").param("state", "모름").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/projects/" + project + "/screens").param("size", "7").cookie(admin))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 볼_수_없는_프로젝트는_없는_것으로_휴지통의_화면은_빠진다() throws Exception {
    String screen = fx.screen("화면", null, null, 1);
    Cookie stranger = flows.ownerSession("other@example.test", "다른 조직");
    mvc.perform(get("/api/v1/projects/" + project + "/screens").cookie(stranger))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"));
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/projects/" + project + "/screens").cookie(member))
        .andExpect(status().isNotFound());
    mvc.perform(flows.write("/api/v1/records/" + screen + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    assertThat(list().path("total").asInt()).isZero();
  }
}
