package dev.mlaa.alm.design.screen;

import static dev.mlaa.alm.design.screen.ScreenDesignFixture.item;
import static dev.mlaa.alm.design.screen.ScreenDesignFixture.items;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.Ids;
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

/** 화면 · 화면 설계서 종류 — 만들기 · 딸린 줄 여섯 · 같은 버전 안 줄 가리킴 검사 · 여러 기록 한 처리 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ScreenDesignKindIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private String project;
  private ScreenDesignFixture fx;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "화면 조직");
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

  @Test
  void 화면과_화면_설계서를_딸린_줄_여섯과_함께_만들고_읽는다() throws Exception {
    String parent = fx.screen("요구 목록", null, "목록", 1);
    String child = fx.screen("요구 상세", parent, "상세", 2);
    JsonNode screen = fx.read(child);
    assertThat(screen.path("no").asString()).isEqualTo("SCR-0002");
    assertThat(screen.path("field_values").path("scr.parent").asString()).isEqualTo(parent);

    String design =
        fx.design(
            child,
            items(
                    item("1", "머리", "영역", null),
                    item("2", "제목", "표시", "1"),
                    item("3", "저장", "버튼", "1"))
                + ",\"scl_lines\":[{\"scl.area\":\"1\",\"scl.place\":\"위\",\"scl.width\":12}]"
                + ",\"sca_lines\":[{\"sca.item\":\"3\",\"sca.trigger\":\"누름\",\"sca.process\":\"저장한다\"}]"
                + ",\"scv_lines\":[{\"scv.item\":\"2\",\"scv.rule\":\"비우지 않음\"}]"
                + ",\"scp_lines\":[{\"scp.role\":\"보기 권한\",\"scp.allowed\":false}]"
                + ",\"scs_lines\":[{\"scs.state\":\"빈 화면\",\"scs.text\":\"아직 없습니다\"}]");
    JsonNode read = fx.read(design);
    assertThat(read.path("no").asString()).isEqualTo("SDS-0001");
    JsonNode values = read.path("field_values");
    assertThat(values.path("sci_lines")).hasSize(3);
    assertThat(values.path("scl_lines").get(0).path("scl.width").asInt()).isEqualTo(12);
    // 서버가 매기는 번호 — 번호 없이 온 동작 · 검증 줄은 1부터
    assertThat(values.path("sca_lines").get(0).path("sca.no").asString()).isEqualTo("1");
    assertThat(values.path("scv_lines").get(0).path("scv.no").asString()).isEqualTo("1");
    assertThat(values.path("scp_lines")).hasSize(1);
    assertThat(values.path("scs_lines")).hasSize(1);
  }

  @Test
  void 같은_버전_안_줄_가리킴이_어긋나면_받지_않는다() throws Exception {
    String screen = fx.screen("화면", null, null, 1);
    String body =
        "{\"kind\":\"화면 설계서\",\"title\":\"설계\",\"field_values\":{\"sds.screen\":\"%s\",%s}}";
    // 없는 영역 번호
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                body.formatted(screen, items(item("1", "제목", "표시", "7"))),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/sci_lines/0/sci.parent"));
    // 영역끼리 돌고 도는 부모
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                body.formatted(screen, items(item("1", "가", "영역", "2"), item("2", "나", "영역", "1"))),
                admin))
        .andExpect(status().isUnprocessableContent());
    // 영역이 아닌 항목을 배치
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                body.formatted(
                    screen,
                    items(item("1", "제목", "표시", null))
                        + ",\"scl_lines\":[{\"scl.area\":\"1\",\"scl.place\":\"본문\"}]"),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/scl_lines/0/scl.area"));
  }

  @Test
  void 화면과_그_화면_설계서를_한_처리로_싣는다() throws Exception {
    UUID screen = Ids.next();
    UUID design = Ids.next();
    String items =
        """
        {"op":"만들기","client_key":"s","record_id":"%s","kind":"화면","title":"새 화면",
         "field_values":{"scr.path":"/n","scr.ext_no":"PG-X-01"}},
        {"op":"만들기","client_key":"d","record_id":"%s","kind":"화면 설계서","title":"새 화면 설계",
         "field_values":{"sds.screen":"%s",%s}}
        """
            .formatted(screen, design, screen, items(item("1", "본문", "영역", null)));
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records:batch",
                "{\"mode\":\"전부 아니면 없음\",\"items\":[%s]}".formatted(items),
                admin))
        .andExpect(status().isCreated());
    assertThat(fx.read(screen.toString()).path("field_values").path("scr.ext_no").asString())
        .isEqualTo("PG-X-01");
    assertThat(fx.read(design.toString()).path("field_values").path("sci_lines")).hasSize(1);
  }
}
