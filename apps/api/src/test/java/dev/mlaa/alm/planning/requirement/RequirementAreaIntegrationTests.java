package dev.mlaa.alm.planning.requirement;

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
  private com.webauthn4j.test.client.ClientPlatform adminDevice;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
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

  /** 저장된 판의 칸 값을 바로 바꾼다 — 판 줄을 막는 트리거를 잠깐 풀고(사람 승인으로 든 값 · 옛 자료의 모양) */
  private void storedValues(String id, String expression) throws Exception {
    Seeds.run(
        postgres,
        "set session_replication_role = replica; update mlaa.record_version set field_values = "
            + expression
            + " where rec_id = '"
            + id
            + "'; set session_replication_role = origin;");
  }

  private int latest(String id) throws Exception {
    return (int) count("select max(ver) from mlaa.record_version where rec_id = '" + id + "'");
  }

  /** 그 판의 칸 값이 조건에 맞으면 1 */
  private long version(String id, int ver, String condition) throws Exception {
    return count(
        "select count(*) from mlaa.record_version v join mlaa.record r on r.id = v.rec_id"
            + " where v.rec_id = '"
            + id
            + "' and v.ver = "
            + ver
            + " and "
            + condition);
  }

  private void post(String id, String action, String body) throws Exception {
    mvc.perform(flows.write("/api/v1/records/" + id + "/" + action, body, admin))
        .andExpect(status().isOk());
  }

  @Test
  void 되돌리기와_지우기와_꺼내기는_칸_속성을_걸지_않고_앞_판_값을_그대로_옮긴다() throws Exception {
    JsonNode created = project("옮기기 프로젝트");
    String project = created.path("id").asString();
    String common = created.path("common_area_id").asString();

    // 영역 — 되돌리기는 번호 칸을 실어 옮겨도 「서버가 채우는 칸」 거부를 걸지 않고 번호가 그대로
    String area =
        flows.body(area(project, "{}").andExpect(status().isCreated())).path("id").asString();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + area,
                "{\"base_version\":1,\"field_values\":{\"rg.status\":\"보류\"}}",
                admin))
        .andExpect(status().isOk());
    post(area, "revert", "{\"base_version\":2,\"to_version\":1}");
    assertThat(
            version(
                area,
                3,
                "v.field_values ->> 'rg.status' = '후보' and v.field_values ->> 'rg.no' = r.no"))
        .isEqualTo(1);
    // 상태가 승인(사람 승인으로 든 값)인 판도 지우기 · 꺼내기는 거부하지 않고 번호 · 상태를 그대로 옮긴다
    storedValues(area, "jsonb_set(field_values, '{rg.status}', '\"승인\"')");
    String kept = "v.field_values ->> 'rg.status' = '승인' and v.field_values ->> 'rg.no' = r.no";
    post(area, "delete", "{\"base_version\":3}");
    assertThat(version(area, latest(area), kept)).isEqualTo(1);
    post(area, "restore", "{\"base_version\":%d}".formatted(latest(area)));
    assertThat(version(area, latest(area), kept)).isEqualTo(1);

    // 요구 — 분야 · 드라이버가 없는 옛 판을 옮겨도 기본값이 들어가지 않는다
    String requirement =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            """
                            {"kind":"요구","title":"옛 요구","field_values":{"req.class":"기능",
                             "req.status":"후보","req.group":"%s","req.order":1}}
                            """
                                .formatted(common),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    storedValues(requirement, "field_values - 'rqa.area' - 'req.driver'");
    mvc.perform(
            flows.put(
                "/api/v1/records/" + requirement,
                """
                {"base_version":1,"field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":2}}
                """
                    .formatted(common),
                admin))
        .andExpect(status().isOk());
    // 값 묶음 고치기는 속성이 걸린다 — 분야는 빈 목록, 드라이버는 앞 판에 없어 없는 채
    assertThat(
            version(
                requirement,
                2,
                "v.field_values -> 'rqa.area' = '[]'::jsonb"
                    + " and not jsonb_exists(v.field_values, 'req.driver')"))
        .isEqualTo(1);
    String bare =
        "not jsonb_exists(v.field_values, 'rqa.area')"
            + " and not jsonb_exists(v.field_values, 'req.driver')";
    post(requirement, "revert", "{\"base_version\":2,\"to_version\":1}");
    assertThat(version(requirement, 3, bare)).isEqualTo(1);
    post(requirement, "delete", "{\"base_version\":3}");
    assertThat(version(requirement, latest(requirement), bare)).isEqualTo(1);
    post(requirement, "restore", "{\"base_version\":%d}".formatted(latest(requirement)));
    assertThat(version(requirement, latest(requirement), bare)).isEqualTo(1);
  }

  /** 판 1을 사람 승인으로 승인본으로 만든다 */
  private void approve(String id) throws Exception {
    JsonNode challenge =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"기록(종류 무관)\",\"target_id\":\"%s\",\"target_version\":1}"
                            .formatted(id),
                        admin))
                .andExpect(status().isCreated()));
    mvc.perform(
            flows.write(
                "/api/v1/approvals",
                "{\"challenge_id\":\"%s\",\"credential\":%s}"
                    .formatted(
                        challenge.path("id").asString(),
                        flows.assertion(adminDevice, challenge.path("public_key"))),
                admin))
        .andExpect(status().isCreated());
  }

  /** 승인 뒤 고친 초안 판(판 2)을 판 1의 값에 식을 걸어 넣는다 */
  private void draftAfterApproval(String id, String expression) throws Exception {
    Seeds.run(
        postgres,
        """
        insert into mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id, field_values)
        select rec_id, 2, org_id, false, title, origin, clock_timestamp(), def_ver, acc_id, %s
        from mlaa.record_version where rec_id = '%s' and ver = 1
        """
            .formatted(expression, id));
  }

  @Test
  void 승인된_적_있는_기록의_폐기와_폐기_복원은_칸_속성을_걸지_않고_새_판에_앞_판_값을_옮긴다() throws Exception {
    JsonNode created = project("폐기 프로젝트");
    String project = created.path("id").asString();
    String common = created.path("common_area_id").asString();
    flows.grantApprover(postgres, admin, project);

    // 영역 — 승인 뒤 초안의 상태가 승인이어도 폐기 · 복원 판은 거부되지 않고 번호가 그대로, 복원은 승인 상태로 돌아온다
    String area =
        flows.body(area(project, "{}").andExpect(status().isCreated())).path("id").asString();
    approve(area);
    draftAfterApproval(area, "jsonb_set(field_values, '{rg.status}', '\"승인\"')");
    post(area, "delete", "{\"base_version\":2}");
    assertThat(
            version(
                area,
                3,
                "v.field_values ->> 'rg.status' = '폐기' and v.field_values ->> 'rg.no' = r.no"))
        .isEqualTo(1);
    post(area, "restore", "{\"base_version\":3}");
    assertThat(
            version(
                area,
                4,
                "v.field_values ->> 'rg.status' = '승인' and v.field_values ->> 'rg.no' = r.no"))
        .isEqualTo(1);

    // 요구 — 분야 · 드라이버가 없는 초안을 폐기 · 복원해도 기본값이 들어가지 않는다
    String requirement =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            """
                            {"kind":"요구","title":"승인 요구","field_values":{"req.class":"기능",
                             "req.status":"후보","req.group":"%s","req.order":1}}
                            """
                                .formatted(common),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    approve(requirement);
    draftAfterApproval(requirement, "field_values - 'rqa.area' - 'req.driver'");
    String bare =
        "not jsonb_exists(v.field_values, 'rqa.area')"
            + " and not jsonb_exists(v.field_values, 'req.driver')";
    post(requirement, "delete", "{\"base_version\":2}");
    assertThat(version(requirement, 3, bare + " and v.field_values ->> 'req.status' = '폐기'"))
        .isEqualTo(1);
    post(requirement, "restore", "{\"base_version\":3}");
    assertThat(version(requirement, 4, bare)).isEqualTo(1);
  }
}
