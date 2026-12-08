package dev.mlaa.foundation.project;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** 역할 할당은 대상 범위를 혼자 덮는 근거 하나로만 허용한다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RoleDelegationIntegrationTests {
  @Autowired MockMvc mvc;
  @Autowired org.testcontainers.postgresql.PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie manager;
  private Cookie recipient;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "위임 조직");
    manager = flows.workSession(owner, "manager@example.test", Seeds.MEMBER_ROLE);
    recipient = flows.workSession(owner, "recipient@example.test", Seeds.MEMBER_ROLE);
    Cookie creator = flows.workSession(owner, "creator@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"위임 프로젝트\"}", creator))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private String me(Cookie session) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString();
  }

  /** 조직이 만든 역할(그 조직 소속) — 근거가 되면 제품 기본 역할과 같이 「남에게 줄 수 있음」만으로 판정한다 */
  private UUID role(String roleClass, String scope, String allowed, String grantable)
      throws Exception {
    UUID id = UUID.randomUUID();
    Seeds.run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver)
          select '%1$s', p.org_id, '%2$s', 1 from mlaa.project p where p.id = '%6$s';
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
          select '%1$s', 1, org_id, '위임 시험 역할', now(), '없음' from mlaa.access_role where id = '%1$s';
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
          select '%1$s', 1, a.id, r.org_id, '%3$s', '%2$s', a.class
          from mlaa.action a, mlaa.access_role r
          where r.id = '%1$s' and a.id = any(string_to_array('%4$s', ','));
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
          select '%1$s', 1, a, r.org_id, '%3$s'
          from unnest(string_to_array('%5$s', ',')) a, mlaa.access_role r
          where r.id = '%1$s' and a <> '';
        """
            .formatted(id, roleClass, scope, allowed, grantable, project));
    return id;
  }

  private String body(String subject, UUID role, String targetProject) {
    return "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"%s\"%s}"
        .formatted(
            subject,
            role,
            targetProject == null ? "조직" : "프로젝트",
            targetProject == null ? "" : ",\"scope_prj_id\":\"" + targetProject + "\"");
  }

  private String give(Cookie subject, UUID role, String targetProject) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/role-grants",
                        flows.grantWithApproval(body(me(subject), role, targetProject), owner),
                        owner))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private void forbidden(ResultActions result, String action) throws Exception {
    result
        .andExpect(status().isForbidden())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"))
        .andExpect(jsonPath("$.status").value(403));
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where decision = '거부' and action_id = '"
                    + action
                    + "'"))
        .isGreaterThan(0);
  }

  @Test
  void 자기_계정에는_같은_역할도_새_역할도_부여하지_못한다() throws Exception {
    give(manager, Seeds.ORG_ADMIN_ROLE, null);
    long before = Seeds.count(postgres, "select count(*) from mlaa.role_grant");
    forbidden(
        mvc.perform(
            flows.write(
                "/api/v1/org/role-grants", body(me(manager), Seeds.MEMBER_ROLE, null), manager)),
        "P-GRANT");
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where decision = '거부' and action_id = 'P-GRANT'"
                    + " and reason = '행위_권한_없음'"))
        .isEqualTo(1);
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.role_grant")).isEqualTo(before);
  }

  @Test
  void 분리된_근거의_행위_합집합으로_역할을_주지_못한다() throws Exception {
    UUID first = role("일반", "프로젝트", "P-GRANT,P-REQ", "P-REQ");
    UUID second = role("일반", "프로젝트", "P-GRANT,P-VIEW-CONTENT", "P-VIEW-CONTENT");
    give(manager, first, project);
    give(manager, second, project);
    UUID target = role("일반", "프로젝트", "P-REQ,P-VIEW-CONTENT", "");
    long before = Seeds.count(postgres, "select count(*) from mlaa.role_grant");
    forbidden(
        mvc.perform(
            flows.write("/api/v1/org/role-grants", body(me(recipient), target, project), manager)),
        "P-GRANT");
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.role_grant")).isEqualTo(before);
  }

  @Test
  void 다른_프로젝트의_위임_상한으로_역할을_주지_못한다() throws Exception {
    UUID delegator = role("일반", "프로젝트", "P-GRANT,P-REQ", "P-REQ");
    give(manager, delegator, project);
    // 조직 범위의 부여 행위가 따로 있어도 프로젝트 위임 상한을 다른 곳에 쓰지 못한다.
    give(manager, role("일반", "조직", "P-GRANT", ""), null);
    UUID target = role("일반", "프로젝트", "P-REQ", "");
    // 프로젝트 역할을 조직 범위로 주는 것은 위임 상한을 보기 전에 범위가 맞지 않아 받지 않는다
    mvc.perform(flows.write("/api/v1/org/role-grants", body(me(recipient), target, null), manager))
        .andExpect(status().isUnprocessableContent());
    Cookie creator = flows.workSession(owner, "other@example.test", Seeds.ORG_ADMIN_ROLE);
    String other =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"다른 프로젝트\"}", creator))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    forbidden(
        mvc.perform(
            flows.write("/api/v1/org/role-grants", body(me(recipient), target, other), manager)),
        "P-GRANT");
  }

  @Test
  void 직접_하지_않는_일도_남에게_줄_수_있음에_있으면_주고_범위_밖은_주지_못한다() throws Exception {
    // 조직이 만든 역할이 근거여도 「남에게 줄 수 있음」만 본다 — 근거 역할은 요구 쓰기를 직접 하지 않는다
    give(manager, role("일반", "프로젝트", "P-GRANT", "P-REQ"), project);
    UUID target = role("일반", "프로젝트", "P-REQ", "");
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(body(me(recipient), target, project), manager),
                manager))
        .andExpect(status().isCreated());
    UUID wider = role("일반", "프로젝트", "P-REQ,P-TASK", "");
    forbidden(
        mvc.perform(
            flows.write("/api/v1/org/role-grants", body(me(recipient), wider, project), manager)),
        "P-GRANT");
    UUID scoped = role("일반", "조직", "P-GRANT,P-REQ", "P-REQ");
    Seeds.run(
        postgres,
        "update mlaa.role_grantable_action set scope = '프로젝트' where role_id = '" + scoped + "'");
    give(manager, scoped, null);
    forbidden(
        mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                body(me(recipient), Seeds.ORG_ADMIN_ROLE, null),
                manager)),
        "P-GRANT");
    UUID orgTarget = role("일반", "조직", "P-REQ", "");
    forbidden(
        mvc.perform(
            flows.write("/api/v1/org/role-grants", body(me(recipient), orgTarget, null), manager)),
        "P-GRANT");
  }

  @Test
  void 근거_하나가_덮으면_그_근거와_역할_판정_버전을_남긴다() throws Exception {
    UUID delegator = role("일반", "프로젝트", "P-GRANT,P-REQ", "P-REQ");
    String basis = give(manager, delegator, project);
    UUID target = role("일반", "프로젝트", "P-REQ", "");
    String granted =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/role-grants",
                            flows.grantWithApproval(body(me(recipient), target, project), manager),
                            manager))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.role_grant where id = '"
                    + granted
                    + "' and basis_grant_id = '"
                    + basis
                    + "' and basis_judged_ver = 1"))
        .isEqualTo(1);
  }

  @Test
  void 새_역할의_다시_줄_수_있는_행위도_근거의_상한을_넘지_못한다() throws Exception {
    give(manager, role("일반", "프로젝트", "P-GRANT,P-REQ", "P-REQ"), project);
    UUID target = role("일반", "프로젝트", "P-REQ", "P-DATA-DESIGN-WRITE");
    long before = Seeds.count(postgres, "select count(*) from mlaa.role_grant");
    forbidden(
        mvc.perform(
            flows.write("/api/v1/org/role-grants", body(me(recipient), target, project), manager)),
        "P-GRANT");
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.role_grant")).isEqualTo(before);
  }

  @Test
  void 계정_발급의_초기_역할도_보유_권한과_단일_근거_상한을_검사한다() throws Exception {
    give(manager, Seeds.ORG_ADMIN_ROLE, null);
    long accounts = Seeds.count(postgres, "select count(*) from mlaa.account");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"프로젝트\"}]}"
                    .formatted(Seeds.PROJECT_MEMBER_ROLE),
                manager))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"));
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.account")).isEqualTo(accounts);
    long issuanceDenials =
        Seeds.count(
            postgres,
            "select count(*) from mlaa.audit_log where action_id = 'P-ACCOUNT-ISSUE' and decision = '거부'");
    // 조직 관리자 기본 역할이 근거면 줄 수 있는 범위만 본다 — 자기는 요구 쓰기가 없어도 편집자 역할을 붙여 발급한다
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"프로젝트\",\"scope_project_id\":\"%s\"}]}"
                    .formatted(Seeds.PROJECT_MEMBER_ROLE, project),
                manager))
        .andExpect(status().isCreated());
    accounts = Seeds.count(postgres, "select count(*) from mlaa.account");
    // 소유자만의 행위(조직 닫기)가 든 역할은 조직 관리자의 줄 수 있는 범위 밖이다
    UUID ownerOnly = role("일반", "조직", "P-ORG-CLOSE", "");
    forbidden(
        mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}]}"
                    .formatted(ownerOnly),
                manager)),
        "P-GRANT");
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.account")).isEqualTo(accounts);
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-ACCOUNT-ISSUE' and decision = '거부'"))
        .isEqualTo(issuanceDenials);
  }

  @Test
  void 조직_관리자도_소유자만의_행위나_서비스_역할은_주지_못하고_거부가_감사에_남는다() throws Exception {
    give(manager, Seeds.ORG_ADMIN_ROLE, null);
    long before = Seeds.count(postgres, "select count(*) from mlaa.role_grant");
    UUID ownerOnly = role("일반", "조직", "P-VIEW-META,P-OWNER-CONTACT", "");
    forbidden(
        mvc.perform(
            flows.write("/api/v1/org/role-grants", body(me(recipient), ownerOnly, null), manager)),
        "P-GRANT");
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where decision = '거부' and action_id = 'P-GRANT'"
                    + " and reason = '범위_밖'"))
        .isEqualTo(1);
    // 줄 수 있는 행위에 소유자만의 행위를 둔 역할도 같다
    UUID regrant = role("일반", "조직", "P-VIEW-META", "P-POLICY-CHANGE");
    forbidden(
        mvc.perform(
            flows.write("/api/v1/org/role-grants", body(me(recipient), regrant, null), manager)),
        "P-GRANT");
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                body(me(recipient), Seeds.SERVICE_ADMIN_ROLE, null),
                manager))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants", body(me(recipient), Seeds.OWNER_ROLE, null), manager))
        .andExpect(status().isUnprocessableContent());
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.role_grant")).isEqualTo(before);
  }

  @Test
  void 승인_전용_역할은_일반_부여_권한으로_주거나_회수하지_못한다() throws Exception {
    // 일반 부여 권한(P-GRANT)만 있고 승인 전용 역할 주기(P-APPROVER-GRANT)는 없는 조직 역할 — 조직 관리자 기본 역할에는 둘 다 있다
    give(
        manager,
        role(
            "일반",
            "조직",
            "P-VIEW-META,P-ACCOUNT-ISSUE,P-ACCOUNT-LINK,P-MEMBER-WRITE,P-GRANT",
            "P-VIEW-META,P-ACCOUNT-ISSUE,P-ACCOUNT-LINK,P-MEMBER-WRITE,P-GRANT"),
        null);
    UUID approver = role("승인 전용", "프로젝트", "P-BASELINE-CHANGE", "");
    forbidden(
        mvc.perform(
            flows.write(
                "/api/v1/org/role-grants", body(me(recipient), approver, project), manager)),
        "P-APPROVER-GRANT");
    // 계정 발급에는 승인 전용 역할을 붙이지 않는다(패스키 다시 확인이 필요한 할당)
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"프로젝트\",\"scope_project_id\":\"%s\"}]}"
                    .formatted(approver, project),
                manager))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/role_grants/0/role_id"));
    // 승인 역할 주기가 있는 소유자는 승인 화면을 열 때와 승인할 때 그 역할을 실어 승인 전용 역할을 준다
    long before = Seeds.count(postgres, "select count(*) from mlaa.role_grant");
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(body(me(recipient), approver, project), owner),
                owner))
        .andExpect(status().isCreated());
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.role_grant")).isEqualTo(before + 1);
    // 회수 권한 검사는 이미 존재하는 할당으로 준비한다. 새 할당 성공의 검증과 구별한다.
    String grant = UUID.randomUUID().toString();
    Seeds.run(
        postgres,
        """
        insert into mlaa.role_grant
          (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id, by_id,
           basis_kind, basis_grant_id, basis_judged_ver, at, same_person, role_class, subject_kind)
          select '%s', g.subject_id, '%s', 1, '프로젝트', '%s', g.org_id, g.by_id,
                 '명시 할당', g.basis_grant_id, g.basis_judged_ver, now(), false, '승인 전용', '작업'
          from mlaa.role_grant g where g.subject_id = '%s' and g.role_id = '%s';
        """
            .formatted(grant, approver, project, me(recipient), Seeds.MEMBER_ROLE));
    forbidden(
        mvc.perform(flows.write("/api/v1/org/role-grants/" + grant + "/revoke", "{}", manager)),
        "P-APPROVER-GRANT");
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.role_grant_revocation where grant_id = '" + grant + "'"))
        .isZero();
    // 권한이 있어도 실패한 회수 · 바꾸기는 승인 전용 역할 주기의 이름으로 감사에 남는다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                owner))
        .andExpect(status().is4xxClientError());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/replace",
                "{\"approval_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\"}"
                    .formatted(UUID.randomUUID(), approver, project),
                owner))
        .andExpect(status().is4xxClientError());
    // 이미 회수된 할당을 다시 회수 · 바꾸려 하면 값 검사 실패 — 이 실패도 같은 행위 이름이다
    Seeds.run(
        postgres,
        """
        insert into mlaa.role_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at)
        select g.id, g.org_id, g.by_id, g.basis_grant_id, g.basis_judged_ver, now()
          from mlaa.role_grant g where g.id = '%s';
        """
            .formatted(grant));
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where decision = '거부' and target_id = '"
                    + grant
                    + "' and action_id = 'P-APPROVER-GRANT'"))
        .isGreaterThanOrEqualTo(3);
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where target_id = '"
                    + grant
                    + "' and action_id = 'P-GRANT'"))
        .isZero();
  }

  @Test
  void 역할_주기_권한이_없는_호출자에게는_할당이_있든_없든_같은_거부가_간다() throws Exception {
    String grant = give(manager, Seeds.VIEWER_ROLE, project);
    String nothing = UUID.randomUUID().toString();
    String approval = "{\"approval_id\":\"" + UUID.randomUUID() + "\"}";
    String replace =
        "{\"approval_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\"}"
            .formatted(UUID.randomUUID(), Seeds.VIEWER_ROLE, project);

    // 조직 구성원 역할뿐인 계정 — 회수 · 바꾸기 모두 있는 할당과 없는 할당에 같은 403
    for (String id : java.util.List.of(grant, nothing)) {
      mvc.perform(flows.write("/api/v1/org/role-grants/" + id + "/revoke", approval, recipient))
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
      mvc.perform(flows.write("/api/v1/org/role-grants/" + id + "/replace", replace, recipient))
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    }
    // 역할 주기 권한이 있는 소유자에게는 지금처럼 없는 할당을 없는 것으로 답한다
    mvc.perform(flows.write("/api/v1/org/role-grants/" + nothing + "/revoke", approval, owner))
        .andExpect(status().isNotFound());
    mvc.perform(flows.write("/api/v1/org/role-grants/" + nothing + "/replace", replace, owner))
        .andExpect(status().isNotFound());
  }

  /** 역할 주기 권한은 있지만 남에게 줄 수 있는 것은 조회자 역할의 행위뿐인 조직 역할을 그 계정에 붙인다 */
  private String narrowGranter(Cookie subject) throws Exception {
    UUID narrow = role("일반", "조직", "P-GRANT,P-VIEW-META", "");
    String grant = UUID.randomUUID().toString();
    Seeds.run(
        postgres,
        """
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
          select '%1$s', 1, ra.action_id, r.org_id, '조직'
          from mlaa.role_allowed_action ra, mlaa.access_role r
          where ra.role_id = '%2$s' and ra.ver = 1 and r.id = '%1$s';
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id,
          basis_kind, at, same_person, role_class, subject_kind)
          select '%4$s', a.id, '%1$s', 1, '조직', null, a.org_id, '명시 할당', now(), false, '일반', '작업'
          from mlaa.account a where a.id = '%3$s';
        update mlaa.organization set auth_ver = auth_ver + 1
          where id = (select org_id from mlaa.account where id = '%3$s');
        """
            .formatted(narrow, Seeds.VIEWER_ROLE, me(subject), grant));
    return grant;
  }

  private String grantOf(Cookie subject, UUID role) throws Exception {
    try (var connection = dev.mlaa.global.testing.DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var rows =
            statement.executeQuery(
                "select id from mlaa.v_effective_grant where subject_id = '"
                    + me(subject)
                    + "' and role_id = '"
                    + role
                    + "'")) {
      assertThat(rows.next()).isTrue();
      return rows.getString(1);
    }
  }

  @Test
  void 회수는_그_역할이_가진_권한을_내가_전부_줄_수_있을_때만_한다() throws Exception {
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    String adminGrant = grantOf(admin, Seeds.ORG_ADMIN_ROLE);
    String own = narrowGranter(manager);
    String viewer = give(recipient, Seeds.VIEWER_ROLE, project);
    String random = "{\"approval_id\":\"" + UUID.randomUUID() + "\"}";

    // 조회자만 줄 수 있는 계정은 조직 관리자 할당을 거두지 못한다 — 바꾸지도 못한다
    mvc.perform(flows.write("/api/v1/org/role-grants/" + adminGrant + "/revoke", random, manager))
        .andExpect(status().isForbidden());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + adminGrant + "/replace",
                "{\"approval_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\"}"
                    .formatted(UUID.randomUUID(), Seeds.VIEWER_ROLE, project),
                manager))
        .andExpect(status().isForbidden());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.role_grant_revocation where grant_id = '"
                    + adminGrant
                    + "'"))
        .isZero();
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'"
                    + " and reason = '범위_밖' and target_id = '"
                    + adminGrant
                    + "'"))
        .isEqualTo(2);

    // 자기가 줄 수 있는 조회자 할당은 거둔다 — 근거는 덮는 그 할당
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + viewer + "/revoke",
                flows.revokeWithApproval(viewer, project, manager),
                manager))
        .andExpect(status().isOk());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.role_grant_revocation where grant_id = '"
                    + viewer
                    + "' and basis_grant_id = '"
                    + own
                    + "'"))
        .isEqualTo(1);
    // 자기 계정의 할당을 스스로 내려놓는 것은 상한 밖이다(역할 주기 권한과 범위만)
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + own + "/revoke",
                flows.revokeWithApproval(own, null, manager),
                manager))
        .andExpect(status().isOk());
  }

  @Test
  void 바꾸기는_새_할당을_줄_수_있어도_옛_할당을_거둘_수_없으면_하지_않는다() throws Exception {
    narrowGranter(manager);
    String editor = give(recipient, Seeds.PROJECT_MEMBER_ROLE, project);

    // 조회자만 줄 수 있는 계정: 편집자 할당을 조회자로 바꾸는 것 — 새 할당(조회자)은 줄 수 있지만 옛 할당(편집자)은 거두지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + editor + "/replace",
                "{\"approval_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\"}"
                    .formatted(UUID.randomUUID(), Seeds.VIEWER_ROLE, project),
                manager))
        .andExpect(status().isForbidden());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.role_grant_revocation where grant_id = '"
                    + editor
                    + "'"))
        .isZero();
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.v_effective_grant where subject_id = '"
                    + me(recipient)
                    + "' and role_id = '"
                    + Seeds.VIEWER_ROLE
                    + "'"))
        .isZero();
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'"
                    + " and reason = '범위_밖' and target_id = '"
                    + editor
                    + "'"))
        .isEqualTo(1);
    // 같은 계정이 새로 주는 것(조회자)은 된다 — 막은 것은 회수 쪽이다
    Cookie other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(body(me(other), Seeds.VIEWER_ROLE, project), manager),
                manager))
        .andExpect(status().isCreated());
  }

  @Test
  void 같은_사람의_다른_계정의_할당은_자기_계정이_아니라_상한을_그대로_받는다() throws Exception {
    String own = narrowGranter(manager);
    // 같은 구성원에 이어진 다른 업무 계정 — 조직 관리자 역할을 가짐
    String sibling = UUID.randomUUID().toString();
    String siblingGrant = UUID.randomUUID().toString();
    Seeds.run(
        postgres,
        """
        insert into mlaa.account (id, org_id, kind, ver)
          select '%1$s', a.org_id, '작업', 1 from mlaa.account a where a.id = '%2$s';
        insert into mlaa.account_link (id, org_id, acc_id, mem_id, start)
          select gen_random_uuid(), l.org_id, '%1$s', l.mem_id, clock_timestamp()
          from mlaa.account_link l where l.acc_id = '%2$s' and l.unlinked_at is null;
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id,
          basis_kind, at, same_person, role_class, subject_kind)
          select '%3$s', '%1$s', '%4$s', 1, '조직', null, a.org_id, '명시 할당', now(), false, '일반', '작업'
          from mlaa.account a where a.id = '%2$s';
        update mlaa.organization set auth_ver = auth_ver + 1
          where id = (select org_id from mlaa.account where id = '%2$s');
        """
            .formatted(sibling, me(manager), siblingGrant, Seeds.ORG_ADMIN_ROLE));
    assertThat(
            Seeds.count(
                postgres,
                "select count(distinct acc_id) from mlaa.account_link where unlinked_at is null"
                    + " and mem_id = (select mem_id from mlaa.account_link where acc_id = '"
                    + me(manager)
                    + "' and unlinked_at is null)"))
        .isEqualTo(2);

    // 내 사람의 다른 계정이 가진 조직 관리자 할당 — 내가 줄 수 없는 권한이라 거두지도 바꾸지도 못한다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + siblingGrant + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                manager))
        .andExpect(status().isForbidden());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + siblingGrant + "/replace",
                "{\"approval_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\"}"
                    .formatted(UUID.randomUUID(), Seeds.VIEWER_ROLE, project),
                manager))
        .andExpect(status().isForbidden());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.role_grant_revocation where grant_id = '"
                    + siblingGrant
                    + "'"))
        .isZero();
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'"
                    + " and reason = '범위_밖' and target_id = '"
                    + siblingGrant
                    + "'"))
        .isEqualTo(2);
    // 자기 계정의 할당은 스스로 내려놓는다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + own + "/revoke",
                flows.revokeWithApproval(own, null, manager),
                manager))
        .andExpect(status().isOk());
  }

  @Test
  void 소유자와_조직_관리자는_지금처럼_남의_할당을_거둔다() throws Exception {
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    Cookie second = flows.workSession(owner, "second@example.test", Seeds.ORG_ADMIN_ROLE);
    String secondGrant = grantOf(second, Seeds.ORG_ADMIN_ROLE);
    String viewer = give(recipient, Seeds.VIEWER_ROLE, project);
    String editor = give(manager, Seeds.PROJECT_MEMBER_ROLE, project);

    // 조직 관리자: 다른 조직 관리자의 할당 · 프로젝트 역할의 할당
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + secondGrant + "/revoke",
                flows.revokeWithApproval(secondGrant, null, admin),
                admin))
        .andExpect(status().isOk());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + viewer + "/revoke",
                flows.revokeWithApproval(viewer, project, admin),
                admin))
        .andExpect(status().isOk());
    // 소유자: 조직 관리자의 할당 · 프로젝트 역할의 할당
    String adminGrant = grantOf(admin, Seeds.ORG_ADMIN_ROLE);
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + editor + "/revoke",
                flows.revokeWithApproval(editor, project, owner),
                owner))
        .andExpect(status().isOk());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + adminGrant + "/revoke",
                flows.revokeWithApproval(adminGrant, null, owner),
                owner))
        .andExpect(status().isOk());
  }
}
