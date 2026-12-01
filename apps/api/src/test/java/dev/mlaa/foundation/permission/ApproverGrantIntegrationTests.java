package dev.mlaa.foundation.permission;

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
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/**
 * 있는 계정에 승인자(승인 전용) 역할 주기 — 승인 화면을 열 때와 승인할 때 역할을 실어, 승인 기록의 행위가 「승인 역할 주기」가 된다. 열 때와 다른 역할로 승인하면 그
 * 승인으로는 승인자 역할을 주지 못한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ApproverGrantIntegrationTests {
  @Autowired MockMvc mvc;
  @Autowired org.testcontainers.postgresql.PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie member;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "승인자 조직");
    member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"승인 시험\"}", owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private String me(Cookie session) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString();
  }

  private Map<String, Object> inputs(Cookie subject, UUID role) throws Exception {
    Map<String, Object> inputs = new HashMap<>();
    inputs.put("subject_id", me(subject));
    inputs.put("role_id", role.toString());
    inputs.put("role_ver", 1);
    inputs.put("scope_kind", "프로젝트");
    inputs.put("scope_prj_id", project);
    return inputs;
  }

  private String body(Map<String, Object> inputs, String approval) {
    return "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\",\"approval_id\":\"%s\"}"
        .formatted(inputs.get("subject_id"), inputs.get("role_id"), project, approval);
  }

  private long approverGrants() throws Exception {
    return Seeds.count(postgres, "select count(*) from mlaa.role_grant where role_class = '승인 전용'");
  }

  @Test
  void 소유자는_있는_계정에_승인자_역할을_패스키로_주고_그_계정은_승인_권한을_얻는다() throws Exception {
    Map<String, Object> in = inputs(member, Seeds.APPROVER_ROLE);
    String role = Seeds.APPROVER_ROLE.toString();
    String approval = flows.managementApproval(owner, "역할 할당", null, project, in, role, role);
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.approval where id = '"
                    + approval
                    + "' and action_id = 'P-APPROVER-GRANT'"))
        .isEqualTo(1);
    String grant =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/org/role-grants", body(in, approval), owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    assertThat(approverGrants()).isEqualTo(1);
    assertThat(
            flows
                .body(
                    mvc.perform(get("/api/v1/me/permissions?project_id=" + project).cookie(member))
                        .andExpect(status().isOk()))
                .path("actions")
                .toString())
        .contains("P-BASELINE-CHANGE");
    // 회수도 대상 할당의 역할 종류로 승인 행위를 정한다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/revoke",
                flows.revokeWithApproval(grant, project, owner),
                owner))
        .andExpect(status().isOk());
  }

  @Test
  void 열_때와_다른_역할로_승인하면_승인자_역할을_주지_못한다() throws Exception {
    Map<String, Object> in = inputs(member, Seeds.APPROVER_ROLE);
    String approver = Seeds.APPROVER_ROLE.toString();
    // 승인할 때 일반 역할로 바꿔 보냄 — 승인 기록의 행위가 역할 주기가 되어 승인자 역할 할당에 쓰이지 않는다
    String swapped =
        flows.managementApproval(
            owner, "역할 할당", null, project, in, approver, Seeds.PROJECT_MEMBER_ROLE.toString());
    mvc.perform(flows.write("/api/v1/org/role-grants", body(in, swapped), owner))
        .andExpect(status().isUnprocessableContent());
    // 승인할 때 역할을 빼도 같다
    String missing = flows.managementApproval(owner, "역할 할당", null, project, in, approver, null);
    mvc.perform(flows.write("/api/v1/org/role-grants", body(in, missing), owner))
        .andExpect(status().isUnprocessableContent());
    // 역할 칸 없이 연 옛 꼴도 승인자 역할에는 쓰이지 않는다
    String legacy = flows.managementApproval(owner, "역할 할당", null, project, in);
    mvc.perform(flows.write("/api/v1/org/role-grants", body(in, legacy), owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(approverGrants()).isZero();
  }

  @Test
  void 승인_역할_주기가_없는_계정은_승인자_역할_승인_화면을_열지_못한다() throws Exception {
    UUID giver = UUID.randomUUID();
    Seeds.run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver)
          select '%1$s', p.org_id, '일반', 1 from mlaa.project p where p.id = '%2$s';
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
          select '%1$s', 1, org_id, '일반 주기만', now(), '없음' from mlaa.access_role where id = '%1$s';
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
          select '%1$s', 1, a.id, r.org_id, '조직', '일반', a.class
          from mlaa.action a, mlaa.access_role r
          where r.id = '%1$s' and a.id in ('P-GRANT', 'P-VIEW-META');
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
          select '%1$s', 1, 'P-VIEW-META', r.org_id, '조직' from mlaa.access_role r where r.id = '%1$s';
        """
            .formatted(giver, project));
    Cookie manager = flows.workSession(owner, "manager@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(
                    "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"조직\"}"
                        .formatted(me(manager), giver),
                    owner),
                owner))
        .andExpect(status().isCreated());
    Map<String, Object> in = inputs(member, Seeds.APPROVER_ROLE);
    byte[] digest =
        java.security.MessageDigest.getInstance("SHA-256")
            .digest(
                tools.jackson.databind.json.JsonMapper.builder()
                    .build()
                    .writeValueAsString(new java.util.TreeMap<>(in))
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8));
    String open =
        "{\"target_kind\":\"역할 할당\",\"target_version\":1,\"project_id\":\"%s\",\"request_digest\":\"%s\",\"role_id\":\"%s\"}"
            .formatted(project, java.util.HexFormat.of().formatHex(digest), Seeds.APPROVER_ROLE);
    mvc.perform(flows.write("/api/v1/approval-challenges", open, manager))
        .andExpect(status().isForbidden());
    // 같은 계정이 일반 역할의 승인 화면은 연다
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                open.replace(Seeds.APPROVER_ROLE.toString(), Seeds.VIEWER_ROLE.toString()),
                manager))
        .andExpect(status().isCreated());
  }

  @Test
  void 역할은_역할_할당의_승인에만_싣는다() throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"권한 역할\",\"target_version\":1,\"request_digest\":\"%s\",\"role_id\":\"%s\"}"
                    .formatted("00".repeat(32), Seeds.APPROVER_ROLE),
                owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"));
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"역할 할당\",\"target_version\":1,\"request_digest\":\"%s\",\"role_id\":\"%s\"}"
                    .formatted("00".repeat(32), Seeds.OWNER_ROLE),
                owner))
        .andExpect(status().isUnprocessableContent());
  }
}
