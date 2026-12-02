package dev.mlaa.foundation.records;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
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
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 기능 영역 — 프로젝트를 만들면 공통 영역이 함께 생기고, 번호는 서버가 매기며, 공통 영역은 폐기하지 못한다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RequirementAreaIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private JsonNode project(String name) throws Exception {
    return flows.body(
        mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", admin))
            .andExpect(status().isCreated())
            .andExpect(responseSchema("post", "/api/v1/projects", 201)));
  }

  private ResultActions area(String project, String fieldValues) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            "{\"kind\":\"요구사항 문서\",\"title\":\"결제\",\"field_values\":" + fieldValues + "}",
            admin));
  }

  @Test
  void 프로젝트를_만들면_공통_영역이_하나_생겨_고정되고_폐기하지_못한다() throws Exception {
    JsonNode created = project("공통 프로젝트");
    String project = created.path("id").asString();
    String common = created.path("common_area_id").asString();

    assertThat(
            count(
                "select count(*) from mlaa.project p join mlaa.record r on r.id = p.common_area_id"
                    + " join mlaa.record_version v on v.rec_id = r.id and v.ver = 1"
                    + " where p.id = '"
                    + project
                    + "' and r.kind = '요구사항 문서' and v.title = '공통'"
                    + " and v.field_values ->> 'rg.status' = '후보'"
                    + " and v.field_values ->> 'rg.no' = r.no"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.record where kind = '요구사항 문서'")).isEqualTo(1);
    mvc.perform(get("/api/v1/projects").cookie(admin))
        .andExpect(jsonPath("$.items[0].common_area_id").value(common));

    // 공통 영역을 폐기로 바꾸면 거부, 다른 칸 고치기는 된다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + common,
                "{\"base_version\":1,\"field_values\":{\"rg.status\":\"폐기\"}}",
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    mvc.perform(
            flows.put(
                "/api/v1/records/" + common,
                "{\"base_version\":1,\"field_values\":{\"rg.status\":\"보류\",\"rg.abbr\":\"공\"}}",
                admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + common).cookie(admin))
        .andExpect(jsonPath("$.field_values['rg.no']").isString())
        .andExpect(jsonPath("$.field_values['rg.status']").value("보류"));
  }

  @Test
  void 공통_영역을_만들다_실패하면_프로젝트도_남지_않는다() throws Exception {
    Seeds.run(
        postgres,
        """
        create function mlaa.tg_test_fail() returns trigger language plpgsql as $$
        begin raise exception '시험용 실패'; end $$;
        create trigger tg_test_fail before insert on mlaa.record
          for each row when (new.kind = '요구사항 문서') execute function mlaa.tg_test_fail();
        """);
    try {
      mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"실패 프로젝트\"}", admin))
          .andExpect(status().is5xxServerError());
    } finally {
      Seeds.run(
          postgres, "drop trigger tg_test_fail on mlaa.record; drop function mlaa.tg_test_fail();");
    }
    assertThat(count("select count(*) from mlaa.project")).isZero();
    assertThat(count("select count(*) from mlaa.record_kind_rule")).isZero();
  }

  @Test
  void 영역의_번호는_서버가_매기고_승인은_사람_승인으로만이다() throws Exception {
    String project = project("번호 프로젝트").path("id").asString();
    area(project, "{\"rg.no\":\"9\",\"rg.status\":\"후보\"}")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/rg.no"));
    area(project, "{\"rg.status\":\"승인\"}")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    String id =
        flows.body(area(project, "{}").andExpect(status().isCreated())).path("id").asString();
    JsonNode read =
        flows.body(
            mvc.perform(get("/api/v1/records/" + id).cookie(admin))
                .andExpect(jsonPath("$.field_values['rg.status']").value("후보")));
    // 번호는 기록 번호 하나 — 칸 값의 번호도 같은 값
    assertThat(read.path("field_values").path("rg.no").asString())
        .isEqualTo(read.path("no").asString());
    // 고칠 때도 번호는 받지 않고, 보내지 않으면 앞 판의 번호 그대로
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                "{\"base_version\":1,\"field_values\":{\"rg.no\":\"7\",\"rg.status\":\"후보\"}}",
                admin))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 영역_목록은_쓰임별_상태_집합과_공통_표지와_요구_수를_낸다() throws Exception {
    JsonNode created = project("목록 프로젝트");
    String project = created.path("id").asString();
    String common = created.path("common_area_id").asString();
    String held =
        flows
            .body(area(project, "{\"rg.status\":\"보류\"}").andExpect(status().isCreated()))
            .path("id")
            .asString();
    area(project, "{\"rg.status\":\"폐기\"}").andExpect(status().isCreated());
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                """
                {"kind":"요구","title":"공통 요구","field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(common),
                admin))
        .andExpect(status().isCreated());

    String url = "/api/v1/projects/" + project + "/requirement-areas";
    mvc.perform(get(url).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/projects/{project_id}/requirement-areas"))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[?(@.id == '" + common + "')].is_common").value(true))
        .andExpect(jsonPath("$.items[?(@.id == '" + common + "')].requirement_count").value(1))
        .andExpect(jsonPath("$.items[?(@.id == '" + held + "')].is_common").value(false))
        .andExpect(jsonPath("$.items[?(@.id == '" + held + "')].requirement_count").value(0))
        .andExpect(jsonPath("$.items[?(@.id == '" + held + "')].display_status").value("보류"));
    mvc.perform(get(url).param("include_discarded", "true").cookie(admin))
        .andExpect(jsonPath("$.total").value(3));
    mvc.perform(get(url).param("use", "select").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(common))
        .andExpect(jsonPath("$.items[0].display_status").value("후보"));
    mvc.perform(get(url).param("use", "approved-document").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get(url).param("use", "모름").cookie(admin))
        .andExpect(status().isUnprocessableContent());
  }
}
