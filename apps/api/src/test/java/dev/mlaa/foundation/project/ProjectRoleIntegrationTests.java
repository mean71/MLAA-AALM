package dev.mlaa.foundation.project;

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
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 프로젝트 만들기 → 만든 사람과 따로 역할을 받은 사람만 본다 → 역할 할당과 회수가 다음 판정부터 듣는다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ProjectRoleIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie member;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private String me(Cookie session) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString();
  }

  private String createProject(Cookie session, String name) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", session))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.version").value(1)))
        .path("id")
        .asString();
  }

  private String grantBody(String subject, String project) {
    return """
    {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
    """
        .formatted(subject, Seeds.PROJECT_MEMBER_ROLE, project);
  }

  @Test
  void 프로젝트는_만든_사람과_역할을_받은_사람만_보고_회수하면_다음_요청부터_안_보인다() throws Exception {
    String project = createProject(admin, "첫 프로젝트");

    // 만든 계정은 그 프로젝트의 관리 역할을 저절로 받고, 기록 종류 규칙과 번호 발급 줄이 함께 생긴다
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where basis_kind = '프로젝트 만든 사람' and scope_prj_id = '"
                    + project
                    + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.record_kind_rule where project_id = '" + project + "'"))
        .isEqualTo(2);
    assertThat(
            count(
                "select count(*) from mlaa.record_number_counter where project_id = '"
                    + project
                    + "'"))
        .isEqualTo(2);
    mvc.perform(get("/api/v1/projects").cookie(admin))
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].name").value("첫 프로젝트"));
    mvc.perform(get("/api/v1/projects").cookie(owner)).andExpect(jsonPath("$.total").value(1));
    mvc.perform(get("/api/v1/projects").cookie(member)).andExpect(jsonPath("$.total").value(0));
    mvc.perform(get("/api/v1/projects/" + project + "/members").cookie(member))
        .andExpect(status().isNotFound());

    JsonNode before =
        flows.body(
            mvc.perform(get("/api/v1/me/permissions").cookie(member))
                .andExpect(responseSchema("/api/v1/me/permissions")));
    String grant =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/role-grants", grantBody(me(member), project), admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    mvc.perform(get("/api/v1/projects").cookie(member)).andExpect(jsonPath("$.total").value(1));
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(member))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/me/permissions"))
        .andExpect(jsonPath("$.scope_kind").value("프로젝트"))
        .andExpect(jsonPath("$.actions[?(@ == 'P-REQ')]").isNotEmpty())
        .andExpect(jsonPath("$.record_kind_actions.요구").value("P-REQ"))
        .andExpect(jsonPath("$.authz_version").value(before.path("authz_version").asInt() + 1));
    mvc.perform(get("/api/v1/projects/" + project + "/members").cookie(member))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[?(@.id == '" + me(member) + "')]").isNotEmpty());

    mvc.perform(get("/api/v1/org/role-grants").cookie(admin))
        .andExpect(responseSchema("/api/v1/org/role-grants"));
    mvc.perform(flows.write("/api/v1/org/role-grants/" + grant + "/revoke", "{}", admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/projects").cookie(member)).andExpect(jsonPath("$.total").value(0));
    // 회수는 할당마다 하나 — 다시 내도 같은 답이고 줄은 하나다
    mvc.perform(flows.write("/api/v1/org/role-grants/" + grant + "/revoke", "{}", admin))
        .andExpect(status().isOk());
    assertThat(count("select count(*) from mlaa.role_grant_revocation")).isEqualTo(1);
    mvc.perform(get("/api/v1/org/role-grants").cookie(admin))
        .andExpect(responseSchema("/api/v1/org/role-grants"))
        .andExpect(jsonPath("$.items[?(@.id == '" + grant + "')].state").value("회수됨"));
  }

  @Test
  void 다른_조직의_주인에게도_남의_프로젝트는_없는_것으로_보인다() throws Exception {
    String project = createProject(admin, "우리 프로젝트");
    Cookie stranger = flows.ownerSession("stranger@example.test", "남의 조직");

    mvc.perform(get("/api/v1/projects/" + project + "/members").cookie(stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects").cookie(stranger)).andExpect(jsonPath("$.total").value(0));
  }

  @Test
  void 프로젝트는_권한이_있는_업무_계정만_만들고_같은_이름은_받지_않는다() throws Exception {
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"소유자가\"}", owner))
        .andExpect(status().isForbidden());
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"구성원이\"}", member))
        .andExpect(status().isForbidden());
    createProject(admin, "같은 이름");
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"같은 이름\"}", admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"x\",\"type\":\"아무거나\"}", admin))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.project")).isEqualTo(1);
  }

  @Test
  void 역할은_권한이_있는_사람이_위임_상한_안에서만_준다() throws Exception {
    String project = createProject(admin, "권한 프로젝트");

    // 구성원은 역할 할당 행위가 없다
    mvc.perform(flows.write("/api/v1/org/role-grants", grantBody(me(admin), project), member))
        .andExpect(status().isForbidden());
    // 주인 역할은 누구도 주지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                """
                {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"조직"}
                """
                    .formatted(me(member), Seeds.OWNER_ROLE),
                owner))
        .andExpect(status().isUnprocessableContent());
    // 조직 관리자는 자기 위임 상한 밖의 행위(구성원 등록 등)가 든 역할을 주지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                """
                {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"조직"}
                """
                    .formatted(me(member), Seeds.ORG_ADMIN_ROLE),
                admin))
        .andExpect(status().isForbidden());
    // 낡은 역할 버전과 범위가 맞지 않는 요청
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                grantBody(me(member), project).replace("\"role_ver\":1", "\"role_ver\":7"),
                admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                """
                {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트"}
                """
                    .formatted(me(member), Seeds.PROJECT_MEMBER_ROLE),
                admin))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.role_grant where basis_kind = '명시 할당'"))
        .isEqualTo(2);
    mvc.perform(get("/api/v1/org/roles").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(5))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.PROJECT_MEMBER_ROLE + "')].grantable")
                .value(true))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.OWNER_ROLE + "')].grantable").value(false))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.PROJECT_MEMBER_ROLE + "')].scope").value("프로젝트"))
        .andExpect(jsonPath("$.items[?(@.id == '" + Seeds.ORG_ADMIN_ROLE + "')].scope").value("조직"))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.ORG_ADMIN_ROLE + "')].name").value("조직 관리자"))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.ORG_ADMIN_ROLE + "')].product_role").value(true))
        .andExpect(jsonPath("$.items[?(@.id == '" + Seeds.ORG_ADMIN_ROLE + "')].version").value(1))
        .andExpect(
            jsonPath(
                    "$.items[?(@.id == '"
                        + Seeds.PROJECT_MEMBER_ROLE
                        + "')].actions[?(@.action_id == 'P-REQ')].scope")
                .value("프로젝트"))
        .andExpect(
            jsonPath(
                    "$.items[?(@.id == '" + Seeds.ORG_ADMIN_ROLE + "')].grantable_actions.length()")
                .value(7))
        .andExpect(jsonPath("$.items[0].access_role_version_name").doesNotExist());
  }
}
