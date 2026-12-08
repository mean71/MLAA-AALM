package dev.mlaa.foundation.project;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.foundation.records.service.KindRegistry;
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
  @Autowired KindRegistry kinds;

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
  void 동시에_온_두_요청은_같은_승인을_한_번만_소비한다() throws Exception {
    String project = createProject(admin, "동시 승인");
    String approved = flows.grantWithApproval(grantBody(me(member), project), owner);
    String approvalId =
        tools.jackson.databind.json.JsonMapper.builder()
            .build()
            .readTree(approved)
            .path("approval_id")
            .asString();
    var start = new java.util.concurrent.CountDownLatch(1);
    var ready = new java.util.concurrent.CountDownLatch(2);
    try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      java.util.concurrent.Callable<org.springframework.mock.web.MockHttpServletResponse> send =
          () -> {
            ready.countDown();
            start.await();
            return mvc.perform(flows.write("/api/v1/org/role-grants", approved, owner))
                .andReturn()
                .getResponse();
          };
      var a = pool.submit(send);
      var b = pool.submit(send);
      try {
        assertThat(ready.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
      } finally {
        start.countDown();
      }
      var replies =
          java.util.List.of(
              a.get(20, java.util.concurrent.TimeUnit.SECONDS),
              b.get(20, java.util.concurrent.TimeUnit.SECONDS));
      assertThat(
              replies.stream()
                  .map(org.springframework.mock.web.MockHttpServletResponse::getStatus)
                  .toList())
          .containsExactlyInAnyOrder(201, 422);
      for (var reply : replies) {
        if (reply.getStatus() == 422) {
          var problem =
              tools.jackson.databind.json.JsonMapper.builder()
                  .build()
                  .readTree(reply.getContentAsString());
          assertThat(problem.path("type").asString())
              .isEqualTo("https://mlaa.dev/problems/value_check_failed");
          assertThat(problem.has("code")).isFalse();
        }
      }
    }
    assertThat(count("select count(*) from mlaa.approval_use where apr_id = '" + approvalId + "'"))
        .isEqualTo(1);
    assertThat(
            count("select count(*) from mlaa.role_grant where approval_id = '" + approvalId + "'"))
        .isEqualTo(1);
  }

  @Test
  void 역할_쓰기의_승인은_같은_입력과_계정에_한_번만_쓰인다() throws Exception {
    String project = createProject(admin, "승인 검사");
    String body = grantBody(me(member), project);
    mvc.perform(flows.write("/api/v1/org/role-grants", body, owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.code").doesNotExist());
    String approved = flows.grantWithApproval(body, owner);
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                approved.replace(project, createProject(admin, "다른 범위")),
                owner))
        .andExpect(status().isUnprocessableContent());
    // 다른 계정(조직 관리자 — 편집자 역할을 줄 수는 있음)도 소유자의 승인을 쓰지 못한다
    mvc.perform(flows.write("/api/v1/org/role-grants", approved, admin))
        .andExpect(status().isUnprocessableContent());
    String id =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/org/role-grants", approved, owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(flows.write("/api/v1/org/role-grants", approved, owner))
        .andExpect(status().isUnprocessableContent());
    java.util.Map<String, Object> replacement =
        java.util.Map.of(
            "subject_id",
            me(member),
            "role_id",
            Seeds.PROJECT_MEMBER_ROLE.toString(),
            "role_ver",
            1,
            "scope_kind",
            "프로젝트",
            "scope_prj_id",
            project);
    String replaceApproval = flows.managementApproval(owner, "역할 할당", id, project, replacement);
    String replaceBody =
        "{\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\",\"approval_id\":\"%s\"}"
            .formatted(Seeds.PROJECT_MEMBER_ROLE, project, replaceApproval);
    String replaced =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/role-grants/" + id + "/replace", replaceBody, owner))
                    .andExpect(status().isOk()))
            .path("id")
            .asString();
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where id = '"
                    + replaced
                    + "' and replaces_id = '"
                    + id
                    + "'"))
        .isEqualTo(1);
    String revoke = flows.revokeWithApproval(replaced, project, owner);
    mvc.perform(flows.write("/api/v1/org/role-grants/" + replaced + "/revoke", "{}", owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/org/role-grants/" + replaced + "/revoke", revoke, owner))
        .andExpect(status().isOk());
    assertThat(count("select count(*) from mlaa.approval_use where action_id = 'P-GRANT'"))
        .isEqualTo(3);
    assertThat(
            count("select count(*) from mlaa.role_grant_revocation where grant_id = '" + id + "'"))
        .isEqualTo(1);
  }

  /** 번호 규칙이 있는 제품 종류 수 — 종류 정의를 더하면 함께 늘어난다(프로젝트 만들 때 종류마다 한 줄) */
  private long ruledKinds() {
    return kinds.all().stream().filter(definition -> definition.rule() != null).count();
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
        .isEqualTo(ruledKinds());
    assertThat(
            count(
                "select count(*) from mlaa.record_number_counter where project_id = '"
                    + project
                    + "'"))
        .isEqualTo(ruledKinds());
    mvc.perform(get("/api/v1/projects").cookie(admin))
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].name").value("첫 프로젝트"));
    mvc.perform(get("/api/v1/projects").cookie(owner)).andExpect(jsonPath("$.total").value(1));
    mvc.perform(get("/api/v1/projects").cookie(member)).andExpect(jsonPath("$.total").value(0));
    mvc.perform(get("/api/v1/projects/" + project + "/members").cookie(member))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(member))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"))
        .andExpect(jsonPath("$.code").doesNotExist())
        .andExpect(jsonPath("$.record_kind_actions").doesNotExist());

    JsonNode before =
        flows.body(
            mvc.perform(get("/api/v1/me/permissions").cookie(member))
                .andExpect(responseSchema("/api/v1/me/permissions")));
    String grant =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/role-grants",
                            flows.grantWithApproval(grantBody(me(member), project), owner),
                            owner))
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
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/revoke",
                flows.revokeWithApproval(grant, project, owner),
                owner))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/projects").cookie(member)).andExpect(jsonPath("$.total").value(0));
    // 다른 요청의 중복 회수는 거부하고 회수 줄은 하나다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/revoke",
                flows.revokeWithApproval(grant, project, owner),
                owner))
        .andExpect(status().isUnprocessableContent());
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
  void 프로젝트는_소유자와_권한을_받은_업무_계정만_만들고_같은_이름은_받지_않는다() throws Exception {
    // 조직 구성원에는 프로젝트 만들기가 없다 — 프로젝트 만들기가 든 역할(조직 관리자)을 받은 계정과 소유자 계정이 만든다
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"구성원이\"}", member))
        .andExpect(status().isForbidden());
    Cookie registrar = flows.workSession(owner, "registrar@example.test", Seeds.ORG_ADMIN_ROLE);
    createProject(registrar, "조직 관리자로");
    createProject(admin, "같은 이름");
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"같은 이름\"}", admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"x\",\"type\":\"아무거나\"}", admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"같은 이름\"}", owner))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.project")).isEqualTo(2);
  }

  @Test
  void 프로젝트_역할은_프로젝트_범위로만_주고_조직_범위로_주면_받지_않는다() throws Exception {
    String subject = me(member);
    String orgWide =
        """
        {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"조직"}
        """
            .formatted(subject, Seeds.PROJECT_MEMBER_ROLE);
    // 역할 주기 — 편집자(프로젝트 역할)를 조직 범위로 주면 조직 안 모든 프로젝트에 효력이 나므로 받지 않는다
    mvc.perform(
            flows.write("/api/v1/org/role-grants", flows.grantWithApproval(orgWide, owner), owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/scope_kind"));
    // 계정 발급 때 붙이는 역할도 같다 — 계정도 생기지 않는다
    long accounts = count("select count(*) from mlaa.account");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}]}"
                    .formatted(Seeds.PROJECT_MEMBER_ROLE),
                owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/role_grants/0/scope_kind"));
    // 조직 역할을 프로젝트 범위로 주는 것도 받지 않는다
    String project = createProject(admin, "범위 시험");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"프로젝트\",\"scope_project_id\":\"%s\"}]}"
                    .formatted(Seeds.ORG_ADMIN_ROLE, project),
                owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.account")).isEqualTo(accounts);
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where subject_id = '"
                    + subject
                    + "' and scope_kind = '조직' and role_id = '"
                    + Seeds.PROJECT_MEMBER_ROLE
                    + "'"))
        .isZero();
  }

  @Test
  void 소유자는_조직의_루트라_프로젝트를_만들고_그_안의_쓰기와_승인도_한다() throws Exception {
    String project = createProject(owner, "소유자가 만든");
    String ownerId = me(owner);
    // 만든 사람의 관리 역할은 업무 계정에만 — 소유자 계정은 이미 조직 범위로 모든 권한이 있어 따로 붙이지 않는다
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where subject_id = '"
                    + ownerId
                    + "' and scope_kind = '프로젝트'"))
        .isZero();
    // 조직 범위로 보고, 그 프로젝트의 쓰기 · 승인도 할 수 있다(서비스 운영 행위 · 에이전트 연결은 없다)
    mvc.perform(get("/api/v1/projects").cookie(owner)).andExpect(jsonPath("$.total").value(1));
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT')]").isNotEmpty())
        .andExpect(jsonPath("$.actions[?(@ == 'P-REQ')]").isNotEmpty())
        .andExpect(jsonPath("$.actions[?(@ == 'P-BASELINE-CHANGE')]").isNotEmpty())
        .andExpect(jsonPath("$.actions[?(@ == 'P-OP-INVITE')]").isEmpty())
        // 에이전트 연결의 책임 계정은 업무 계정만 — 소유자 계정에는 없다
        .andExpect(jsonPath("$.actions[?(@ == 'P-MCP-CONN')]").isEmpty());
    // 소유자가 그 프로젝트의 편집자 역할을 업무 계정에 준다 — 받은 계정이 요구를 쓴다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(grantBody(me(member), project), owner),
                owner))
        .andExpect(status().isCreated());
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(member))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.actions[?(@ == 'P-REQ')]").isNotEmpty());
  }

  @Test
  void 조직_관리자는_내용_쓰기_권한이_없어도_프로젝트_역할을_주고_프로젝트_관리자는_주지_못한다() throws Exception {
    // 프로젝트 만들기가 든 역할의 업무 계정이 만들면 그 계정이 그 프로젝트의 프로젝트 관리자가 된다
    Cookie registrar =
        flows.workSession(owner, "pm@example.test", Seeds.projectMakerRole(postgres));
    String project = createProject(registrar, "관리자가 주는 역할");
    String subject = me(member);
    String grant =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/role-grants",
                            flows.grantWithApproval(grantBody(subject, project), admin),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 받은 계정은 그 프로젝트에서 요구를 쓴다 — 준 조직 관리자 자신은 요구 쓰기가 없다
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(member))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.actions[?(@ == 'P-REQ')]").isNotEmpty());
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.actions[?(@ == 'P-REQ')]").isEmpty());
    // 할당 줄은 조직 관리자 기본 역할 할당을 근거로 남고, 허용이 감사에 남는다
    String adminId = me(admin);
    assertThat(
            count(
                "select count(*) from mlaa.role_grant g join mlaa.role_grant b on b.id = g.basis_grant_id"
                    + " where g.id = '"
                    + grant
                    + "' and g.by_id = '"
                    + adminId
                    + "' and b.role_id = '"
                    + Seeds.ORG_ADMIN_ROLE
                    + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '허용'"
                    + " and acc_id = '"
                    + adminId
                    + "' and target_id = '"
                    + grant
                    + "'"))
        .isEqualTo(1);
    // 조회자 · 프로젝트 관리자 역할도 줄 수 있는 범위 안이다(위임 판정은 지나고 승인이 없어 422)
    for (java.util.UUID role : java.util.List.of(Seeds.VIEWER_ROLE, Seeds.PROJECT_ADMIN_ROLE)) {
      mvc.perform(
              flows.write(
                  "/api/v1/org/role-grants",
                  grantBody(subject, project)
                      .replace(Seeds.PROJECT_MEMBER_ROLE.toString(), role.toString()),
                  admin))
          .andExpect(status().isUnprocessableContent())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    }

    // 프로젝트 관리자(프로젝트를 만든 계정)는 역할을 주는 행위가 없다
    Cookie other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    long denials =
        count(
            "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'");
    mvc.perform(flows.write("/api/v1/org/role-grants", grantBody(me(other), project), registrar))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'"))
        .isGreaterThan(denials);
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
    // 서비스 역할은 누구도 주지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                """
                {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"조직"}
                """
                    .formatted(me(member), Seeds.SERVICE_ADMIN_ROLE),
                admin))
        .andExpect(status().isUnprocessableContent());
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

    // 발급 때 붙은 셋뿐 — 관리자의 조직 관리자 · 서버가 붙인 바탕 역할, 구성원의 바탕 역할. 거부된 요청은 줄을 남기지 않는다
    assertThat(count("select count(*) from mlaa.role_grant where basis_kind = '명시 할당'"))
        .isEqualTo(3);
    mvc.perform(get("/api/v1/org/roles").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(8))
        // 조직 관리자는 편집자의 행위(요구 쓰기 등)를 직접 하지 못해도 줄 수 있는 범위 안이라 편집자 역할을 준다
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.PROJECT_MEMBER_ROLE + "')].grantable")
                .value(true))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.SERVICE_ADMIN_ROLE + "')].grantable")
                .value(false))
        // 허용 행위가 없는 조직 구성원 역할도 조직 범위로 줄 수 있다
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.MEMBER_ROLE + "')].grantable").value(true))
        .andExpect(jsonPath("$.items[?(@.id == '" + Seeds.MEMBER_ROLE + "')].scope").value("조직"))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + Seeds.MEMBER_ROLE + "')].actions.length()").value(0))
        // 거둔 제품 기본 역할(프로젝트 등록)은 목록에 없다
        .andExpect(jsonPath("$.items[?(@.name == '프로젝트 등록')]").isEmpty())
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
                .value(32))
        .andExpect(jsonPath("$.items[0].access_role_version_name").doesNotExist());
  }
}
