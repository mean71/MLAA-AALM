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
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 화면 그림 자료 읽기 — 탭 합침 · 배치 없는 영역 · 화면 기록 ID로 부름 · 볼 권한 · 조직 경계 · 없는 기록 · 휴지통 · 종류 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ScreenDrawingModelIntegrationTests {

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

  private JsonNode model(String design) throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/records/" + design + "/drawing-model").cookie(admin))
            .andExpect(status().isOk()));
  }

  @Test
  void 탭은_부모_화면과_합쳐_그리고_머리에_형제_탭을_싣는다() throws Exception {
    String list = fx.screen("화면 목록", null, "목록", 1);
    String detail = fx.screen("화면 상세", list, "상세", 1);
    String first = fx.screen("본문", detail, "탭", 1);
    String second = fx.screen("이력", detail, "탭", 2);
    fx.design(
        detail,
        items(item("1", "머리", "영역", null), item("2", "제목", "표시", "1"))
            + ",\"scl_lines\":[{\"scl.area\":\"1\",\"scl.place\":\"위\",\"scl.width\":12}]");
    String firstDesign =
        fx.design(first, items(item("1", "그림", "영역", null), item("2", "폭", "입력", "1")));
    fx.design(second, items(item("1", "이력 표", "표", null)));

    JsonNode model = model(firstDesign);
    JsonNode head = model.path("head");
    assertThat(head.path("screen_record_id").asString()).isEqualTo(first);
    assertThat(head.path("design_record_id").asString()).isEqualTo(firstDesign);
    assertThat(head.path("page_kind").asString()).isEqualTo("탭");
    assertThat(head.path("parent").path("id").asString()).isEqualTo(detail);
    assertThat(head.path("tabs")).hasSize(2);
    assertThat(head.path("tabs").get(0).path("id").asString()).isEqualTo(first);
    assertThat(head.path("tabs").get(0).path("current").asBoolean()).isTrue();
    assertThat(head.path("tabs").get(1).path("id").asString()).isEqualTo(second);
    // 부모 화면의 줄 + 이 탭의 줄 — 어디서 왔는지 가른다
    assertThat(model.path("areas")).hasSize(2);
    assertThat(model.path("areas").get(0).path("source_screen_id").asString()).isEqualTo(detail);
    assertThat(model.path("areas").get(0).path("layout").path("place").asString()).isEqualTo("위");
    assertThat(model.path("areas").get(1).path("source_screen_id").asString()).isEqualTo(first);
    // 배치 줄이 없는 영역은 layout이 null
    assertThat(model.path("areas").get(1).has("layout")).isTrue();
    assertThat(model.path("areas").get(1).path("layout").isNull()).isTrue();
    assertThat(model.path("items")).hasSize(2);
    assertThat(model.path("items").get(1).path("ui_type").isMissingNode()).isTrue();
    assertThat(model.path("basis").path("design_version").asInt()).isEqualTo(1);
    assertThat(model.path("basis").path("state").asString()).isEqualTo("초안");
  }

  @Test
  void 탭을_가진_화면은_첫_탭과_합치고_부모가_없으면_null() throws Exception {
    String detail = fx.screen("화면 상세", null, "상세", 1);
    String first = fx.screen("본문", detail, "탭", 1);
    String design = fx.design(detail, items(item("1", "머리", "영역", null)));
    fx.design(first, items(item("1", "그림", "영역", null)));
    JsonNode model = model(design);
    assertThat(model.path("head").path("parent").isNull()).isTrue();
    assertThat(model.path("head").path("tabs").get(0).path("current").asBoolean()).isFalse();
    assertThat(model.path("areas")).hasSize(2);
  }

  @Test
  void 화면_기록_ID로_부르면_그_화면의_설계서를_그리고_설계서가_없으면_없다고_답한다() throws Exception {
    String screen = fx.screen("화면", null, null, 1);
    mvc.perform(get("/api/v1/records/" + screen + "/drawing-model").cookie(admin))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.detail").value("이 화면의 화면 설계서가 아직 없습니다"));
    String design = fx.design(screen, items(item("1", "본문", "영역", null)));
    JsonNode model = model(screen);
    assertThat(model.path("head").path("design_record_id").asString()).isEqualTo(design);
    assertThat(model.path("head").path("screen_record_id").asString()).isEqualTo(screen);
    assertThat(model.path("areas")).hasSize(1);
  }

  @Test
  void 볼_수_없거나_없거나_휴지통이면_없는_것으로_다른_종류면_422() throws Exception {
    String screen = fx.screen("화면", null, null, 1);
    String design = fx.design(screen, items(item("1", "본문", "영역", null)));
    Cookie stranger = flows.ownerSession("other@example.test", "다른 조직");
    mvc.perform(get("/api/v1/records/" + design + "/drawing-model").cookie(stranger))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"));
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/records/" + design + "/drawing-model").cookie(member))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + UUID.randomUUID() + "/drawing-model").cookie(admin))
        .andExpect(status().isNotFound());
    // 다른 종류(요구사항 문서)는 그릴 수 없다
    String area = flows.functionArea(admin, project);
    mvc.perform(get("/api/v1/records/" + area + "/drawing-model").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/records/" + design + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + design + "/drawing-model").cookie(admin))
        .andExpect(status().isNotFound());
  }
}
