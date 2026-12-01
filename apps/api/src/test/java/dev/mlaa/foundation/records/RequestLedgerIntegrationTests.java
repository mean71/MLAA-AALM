package dev.mlaa.foundation.records;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 같은 요청의 한 번 처리 — 주체 × 요청 ID마다 처음 결과 요지를 남기고, 다시 오면 그 결과를 준다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RequestLedgerIntegrationTests {

  /** 요청 기록 대상 연산 — 이 밖의 연산(가입 · 로그인 · 프로젝트 등)은 줄을 남기지 않는다 */
  private static final String TARGETS =
      "'post_projects_project_id_records', 'put_records_record_id',"
          + " 'post_projects_project_id_change_requests', 'post_change_requests_change_request_id_apply',"
          + " 'post_change_requests_change_request_id_reject', 'post_org_role_grants',"
          + " 'post_org_role_grants_grant_id_revoke', 'post_org_role_grants_grant_id_replace',"
          + " 'post_org_members', 'post_org_accounts', 'post_org_roles', 'put_org_roles_role_id',"
          + " 'post_org_roles_role_id_archive', 'post_org_roles_role_id_restore'";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie other;
  private String project;
  private String area;
  private String otherGrant;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"원장 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    area = flows.functionArea(admin, project);
    otherGrant = grantProjectRole(other, Seeds.PROJECT_MEMBER_ROLE);
  }

  /** 프로젝트 역할 하나를 준다(사람 승인과 함께) — 할당 ID */
  private String grantProjectRole(Cookie target, java.util.UUID role) throws Exception {
    String account =
        flows
            .body(
                mvc.perform(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                            "/api/v1/me")
                        .cookie(target)))
            .path("id")
            .asString();
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/role-grants",
                        flows.grantWithApproval(
                            """
                            {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
                            """
                                .formatted(account, role, project),
                            owner),
                        owner))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private String body(String title) {
    return """
    {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
     "req.group":"%s","req.order":1}}
    """
        .formatted(title, area);
  }

  private ResultActions create(Cookie session, String key, String json) throws Exception {
    return mvc.perform(
        post("/api/v1/projects/" + project + "/records")
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(json)
            .cookie(session));
  }

  private ResultActions update(Cookie session, String key, String record, String json)
      throws Exception {
    return mvc.perform(
        put("/api/v1/records/" + record)
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(json)
            .cookie(session));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private String accountOf(String email) throws Exception {
    try (Connection connection = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            connection.prepareStatement(
                "select l.acc_id from mlaa.account_link l join mlaa.member m on m.id = l.mem_id"
                    + " join mlaa.account a on a.id = l.acc_id"
                    + " where m.email = ? and a.kind = '작업' and l.unlinked_at is null")) {
      statement.setString(1, email);
      try (ResultSet row = statement.executeQuery()) {
        assertThat(row.next()).isTrue();
        return row.getString(1);
      }
    }
  }

  @Test
  void 응답을_잃고_같은_요청을_다시_보내면_처음_결과를_주고_한_번만_적용한다() throws Exception {
    JsonNode first = flows.body(create(admin, "k-1", body("한 번")).andExpect(status().isCreated()));
    // 띄어쓰기 · 칸 차례가 달라도 같은 내용이다
    String reordered =
        """
        {"field_values":{"req.order":1,"req.group":"%s","req.status":"후보","req.class":"기능"},
           "title":"한 번","kind":"요구"}
        """
            .formatted(area);
    JsonNode again = flows.body(create(admin, "k-1", reordered).andExpect(status().isCreated()));

    assertThat(again).isEqualTo(first);
    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + first.path("id").asString()
                    + "' and decision = '허용'"))
        .isEqualTo(1);
    // 결과 요지는 응답을 다시 만들 칸만(ID · 버전 · 줄 열쇠) — 본문 글은 남지 않는다
    assertThat(
            count(
                "select count(*) from mlaa.request_log where id = 'k-1'"
                    + " and op = 'post_projects_project_id_records' and status = 201"
                    + " and (result::jsonb - 'id' - 'version' - 'line_keys') = '{}'::jsonb"
                    + " and result not like '%한 번%'"))
        .isEqualTo(1);
  }

  @Test
  void 같은_열쇠에_다른_내용이면_422로_거부하고_처음_요청은_그대로_둔다() throws Exception {
    create(admin, "k-2", body("처음")).andExpect(status().isCreated());
    create(admin, "k-2", body("다른 내용"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.code").doesNotExist())
        .andExpect(jsonPath("$.errors[0].field").value("Idempotency-Key"));
    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.request_log where id = 'k-2'")).isEqualTo(1);
  }

  @Test
  void 주체가_다르면_같은_열쇠도_다른_요청이다() throws Exception {
    create(admin, "k-3", body("같은 열쇠")).andExpect(status().isCreated());
    create(other, "k-3", body("같은 열쇠")).andExpect(status().isCreated());
    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isEqualTo(2);
    assertThat(count("select count(*) from mlaa.request_log where id = 'k-3'")).isEqualTo(2);
  }

  @Test
  void 같은_요청을_처리하는_중이면_409이고_효과가_없다() throws Exception {
    String subject = accountOf("admin@example.test");
    try (Connection holder = DbAccounts.connectAsAdmin(postgres);
        Statement statement = holder.createStatement()) {
      statement.execute(
          "select pg_advisory_lock(hashtextextended('" + subject + "' || chr(1) || 'k-4', 0))");
      create(admin, "k-4", body("처리 중"))
          .andExpect(status().isConflict())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/request_in_progress"));
      statement.execute(
          "select pg_advisory_unlock(hashtextextended('" + subject + "' || chr(1) || 'k-4', 0))");
    }
    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isZero();
    // 잠금이 풀린 뒤 같은 요청은 새로 판정해 적용한다
    create(admin, "k-4", body("처리 중")).andExpect(status().isCreated());
    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isEqualTo(1);
  }

  @Test
  void 실패한_요청은_줄을_남기지_않아_같은_열쇠로_다시_보내면_새로_판정한다() throws Exception {
    String record =
        flows
            .body(create(admin, "k-5", body("고칠 요구")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    String second = "{\"base_version\":2,\"title\":\"둘째 판 위에서\"}";
    update(admin, "k-6", record, second).andExpect(status().isConflict());
    assertThat(count("select count(*) from mlaa.request_log where id = 'k-6'")).isZero();
    update(admin, "k-7", record, "{\"base_version\":1,\"title\":\"둘째 판\"}")
        .andExpect(status().isOk());
    update(admin, "k-6", record, second)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(3));
  }

  @Test
  void 다시_받을_때도_권한을_지금_판정한다() throws Exception {
    create(other, "k-8", body("권한 거둠")).andExpect(status().isCreated());
    String grant = otherGrant;
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/revoke",
                flows.revokeWithApproval(grant, project, owner),
                owner))
        .andExpect(status().isOk());

    // 프로젝트 역할을 거두면 프로젝트가 보이지 않는다 — 처음 결과를 다시 주지 않고 거부한다
    create(other, "k-8", body("권한 거둠")).andExpect(status().isNotFound());
    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isEqualTo(1);
  }

  private ResultActions orgWrite(String path, String key, String json) throws Exception {
    return mvc.perform(
        post(path)
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(json)
            .cookie(admin));
  }

  @Test
  void 발급_중_끊겨_같은_요청_ID로_다시_보내면_구성원과_계정이_하나만_생긴다() throws Exception {
    long members = count("select count(*) from mlaa.member");
    long accounts = count("select count(*) from mlaa.account");
    String member = "{\"name\":\"다시 누른 사람\",\"email\":\"again@example.test\"}";
    String memberId =
        flows
            .body(orgWrite("/api/v1/org/members", "m-1", member).andExpect(status().isCreated()))
            .path("id")
            .asString();
    orgWrite("/api/v1/org/members", "m-1", member)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(memberId));
    // 같은 요청 ID에 다른 내용은 거부
    orgWrite("/api/v1/org/members", "m-1", member.replace("다시 누른 사람", "다른 사람"))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.member")).isEqualTo(members + 1);

    String account =
        "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}]}"
            .formatted(Seeds.MEMBER_ROLE);
    String accountId =
        flows
            .body(orgWrite("/api/v1/org/accounts", "a-1", account).andExpect(status().isCreated()))
            .path("id")
            .asString();
    orgWrite("/api/v1/org/accounts", "a-1", account)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(accountId));
    assertThat(count("select count(*) from mlaa.account")).isEqualTo(accounts + 1);
    assertThat(count("select count(*) from mlaa.role_grant where subject_id = '" + accountId + "'"))
        .isEqualTo(1);
  }

  @Test
  void 역할_만들기와_보관을_같은_요청_ID로_다시_보내면_한_번만_처리한다() throws Exception {
    java.util.Map<String, Object> inputs = new java.util.HashMap<>();
    inputs.put("allowed_actions", java.util.List.of("P-VIEW-META"));
    inputs.put("base_version", null);
    inputs.put("grantable_actions", java.util.List.of());
    inputs.put("impact_fingerprint", null);
    inputs.put("name", "감사 담당");
    inputs.put("role_class", "일반");
    inputs.put("role_id", null);
    inputs.put("scope_kind", "조직");
    String approval = flows.managementApproval(owner, "권한 역할", null, null, inputs);
    String role =
        "{\"name\":\"감사 담당\",\"role_class\":\"일반\",\"scope_kind\":\"조직\","
            + "\"allowed_actions\":[\"P-VIEW-META\"],\"grantable_actions\":[],\"approval_id\":\""
            + approval
            + "\"}";
    long roles = count("select count(*) from mlaa.access_role");
    String roleId =
        flows
            .body(ownerWrite("/api/v1/org/roles", "r-1", role).andExpect(status().isCreated()))
            .path("id")
            .asString();
    ownerWrite("/api/v1/org/roles", "r-1", role)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(roleId));
    assertThat(count("select count(*) from mlaa.access_role")).isEqualTo(roles + 1);

    String archive = "/api/v1/org/roles/" + roleId + "/archive";
    ownerWrite(archive, "r-2", "{\"base_version\":1}").andExpect(status().isOk());
    // 처음 결과를 다시 준다 — 이미 보관했다는 거부가 아니다
    ownerWrite(archive, "r-2", "{\"base_version\":1}").andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.request_log where op in ('post_org_roles',"
                    + " 'post_org_roles_role_id_archive')"))
        .isEqualTo(2);
  }

  private ResultActions ownerWrite(String path, String key, String json) throws Exception {
    return mvc.perform(
        post(path)
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(json)
            .cookie(owner));
  }

  @Test
  void 대상이_아닌_연산은_요청_기록을_남기지_않는다() throws Exception {
    // 가입 · 로그인 · 프로젝트 만들기는 이미 지났다 — 기록 계열 쓰기 · 역할 주기 · 역할 쓰기 · 구성원 등록 · 계정 발급만 줄이 있다
    assertThat(count("select count(*) from mlaa.request_log where op not in (" + TARGETS + ")"))
        .isZero();
    assertThat(count("select count(*) from mlaa.request_log where op = 'post_org_role_grants'"))
        .isEqualTo(1);
  }
}
