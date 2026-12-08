package dev.mlaa.foundation.permission;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 계정에 직접 켜는 권한 — 켜기 · 끄기 · 계정 발급에 실린 직접 허용.
 *
 * <p>직접 켠 행위는 다음 판정부터 「할 수 있음」으로 통하고 끄면 다음 판정부터 거부된다. 켜는 사람의 역할 할당 하나가 역할 주기 권한을 갖고 그 행위를 「남에게 줄 수
 * 있음」에 갖고 범위를 혼자 덮을 때만 켠다. 직접 허용만 가진 계정은 남에게 아무것도 주지 못한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DirectGrantIntegrationTests {

  private static final String ACTION = "P-PROJECT-CREATE";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie worker;
  private String workerId;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "직접 허용 조직");
    worker = flows.workSession(owner, "worker@example.test", Seeds.MEMBER_ROLE);
    workerId = me(worker);
  }

  private String me(Cookie session) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString();
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private static List<String> texts(JsonNode array) {
    List<String> out = new ArrayList<>();
    array.forEach(item -> out.add(item.asString()));
    return out;
  }

  private String text(String sql) throws Exception {
    try (Connection connection = dev.mlaa.global.testing.DbAccounts.connectAsAdmin(postgres);
        Statement statement = connection.createStatement();
        ResultSet rows = statement.executeQuery(sql)) {
      return rows.next() ? String.valueOf(rows.getObject(1)) : "";
    }
  }

  private static String body(String subject, String action, @Nullable String project) {
    return "{\"subject_id\":\"%s\",\"action_id\":\"%s\",\"scope_kind\":\"%s\"%s}"
        .formatted(
            subject,
            action,
            project == null ? "조직" : "프로젝트",
            project == null ? "" : ",\"scope_prj_id\":\"" + project + "\"");
  }

  /** 켜기 요청 본문 — 그 입력에 묶인 승인을 받은 것 */
  private String approved(Cookie granter, String subject, String action, @Nullable String project)
      throws Exception {
    Map<String, Object> inputs = new LinkedHashMap<>();
    inputs.put("subject_id", subject);
    inputs.put("action_id", action);
    inputs.put("scope_kind", project == null ? "조직" : "프로젝트");
    inputs.put("scope_prj_id", project);
    String approval = flows.managementApproval(granter, "직접 허용", null, project, inputs);
    String plain = body(subject, action, project);
    return plain.substring(0, plain.length() - 1) + ",\"approval_id\":\"" + approval + "\"}";
  }

  private static String unapproved(String subject, String action, @Nullable String project) {
    String plain = body(subject, action, project);
    return plain.substring(0, plain.length() - 1)
        + ",\"approval_id\":\""
        + UUID.randomUUID()
        + "\"}";
  }

  /** 요청 번호를 정해 보내는 쓰기 — 같은 요청을 다시 보낼 때 쓴다 */
  private static MockHttpServletRequestBuilder keyed(
      String path, String body, Cookie session, String key) {
    return post(path)
        .with(csrf())
        .header("Idempotency-Key", key)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body)
        .cookie(session);
  }

  private ResultActions enable(Cookie granter, String subject, @Nullable String project)
      throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/org/action-grants", approved(granter, subject, ACTION, project), granter));
  }

  private String enabled(Cookie granter, String subject, @Nullable String project)
      throws Exception {
    return flows
        .body(
            enable(granter, subject, project)
                .andExpect(responseSchema("post", "/api/v1/org/action-grants", 201)))
        .path("id")
        .asString();
  }

  private ResultActions disable(Cookie granter, String grant, @Nullable String project)
      throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/org/action-grants/" + grant + "/revoke",
            "{\"approval_id\":\""
                + flows.managementApproval(granter, "직접 허용 끔", grant, project, Map.of())
                + "\"}",
            granter));
  }

  private ResultActions makeProject(Cookie session, String name) throws Exception {
    return mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", session));
  }

  /** 조직이 만든 역할 하나(시험용 — 조직이 권한 설정에서 만들 역할을 대신한다)를 그 계정에 조직 · 프로젝트 범위로 붙인다 */
  private void giveRole(
      String account, String scope, @Nullable String project, String allowed, String grantable)
      throws Exception {
    UUID role = UUID.randomUUID();
    Seeds.run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver)
          select '%1$s', a.org_id, '일반', 1 from mlaa.account a where a.id = '%2$s';
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
          select '%1$s', 1, org_id, '직접 허용 시험 역할 ' || left('%1$s', 8), now(), '없음'
          from mlaa.access_role where id = '%1$s';
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
          select '%1$s', 1, a.id, r.org_id, '%3$s', '일반', a.class
          from mlaa.action a, mlaa.access_role r
          where r.id = '%1$s' and a.id = any(string_to_array('%5$s', ','));
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
          select '%1$s', 1, a, r.org_id, '%3$s'
          from unnest(string_to_array('%6$s', ',')) a, mlaa.access_role r
          where r.id = '%1$s' and a <> '';
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id,
          basis_kind, at, same_person, role_class, subject_kind)
          select gen_random_uuid(), a.id, '%1$s', 1, '%3$s', %4$s, a.org_id,
            '프로젝트 만든 사람', now(), false, '일반', '작업' from mlaa.account a where a.id = '%2$s';
        update mlaa.organization set auth_ver = auth_ver + 1
          where id = (select org_id from mlaa.account where id = '%2$s');
        """
            .formatted(
                role,
                account,
                scope,
                project == null ? "null" : "'" + project + "'",
                allowed,
                grantable));
  }

  @Test
  void 직접_켜면_다음_판정부터_할_수_있고_끄면_다음_판정부터_거부된다() throws Exception {
    makeProject(worker, "켜기 전").andExpect(status().isForbidden());
    long version = count("select auth_ver from mlaa.organization where name = '직접 허용 조직'");

    String grant = enabled(owner, workerId, null);

    assertThat(count("select auth_ver from mlaa.organization where name = '직접 허용 조직'"))
        .isEqualTo(version + 1);
    // 줄: 근거 = 켠 계정(소유자 계정)의 주인 역할 할당, 승인이 남는다
    assertThat(
            count(
                """
                select count(*) from mlaa.account_action_grant d
                  join mlaa.role_grant b on b.id = d.basis_grant_id and b.subject_id = d.by_id
                 where d.id = '%s' and d.subject_id = '%s' and d.action_id = 'P-PROJECT-CREATE'
                   and d.scope_kind = '조직' and d.scope_prj_id is null and b.role_class = '주인'
                   and d.approval_id is not null and d.basis_judged_ver = 1
                """
                    .formatted(grant, workerId)))
        .isEqualTo(1);
    // 내 유효 권한: 행위 목록에 들고 온 곳은 「직접」
    mvc.perform(get("/api/v1/me/permissions").cookie(worker))
        .andExpect(responseSchema("/api/v1/me/permissions"))
        .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT-CREATE')]").isNotEmpty())
        .andExpect(jsonPath("$.action_sources['P-PROJECT-CREATE'][0]").value("직접"))
        .andExpect(jsonPath("$.action_sources['P-PROJECT-CREATE'][1]").doesNotExist());
    // 계정 상세: 직접 허용 줄과 유효 권한의 온 곳
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(responseSchema("/api/v1/org/accounts/{account_id}"))
        .andExpect(jsonPath("$.action_grants[1]").doesNotExist())
        .andExpect(jsonPath("$.action_grants[0].id").value(grant))
        .andExpect(jsonPath("$.action_grants[0].state").value("켜짐"))
        .andExpect(jsonPath("$.action_grants[0].by_id").value(me(owner)))
        .andExpect(
            jsonPath("$.effective_actions[?(@.action_id == 'P-PROJECT-CREATE')].sources[0].kind")
                .value("직접"))
        .andExpect(
            jsonPath(
                    "$.effective_actions[?(@.action_id == 'P-PROJECT-CREATE')].sources[0].grant_id")
                .value(grant));

    // 직접 켠 권한으로 프로젝트를 만들면 그 프로젝트의 관리자가 된다. 감사 근거는 직접 허용
    String project =
        flows
            .body(makeProject(worker, "직접 켠 뒤").andExpect(status().isCreated()))
            .path("id")
            .asString();
    assertThat(
            count(
                """
                select count(*) from mlaa.v_effective_grant g
                 where g.subject_id = '%s' and g.role_id = '%s' and g.scope_prj_id = '%s'
                   and g.basis_kind = '프로젝트 만든 사람'
                """
                    .formatted(workerId, Seeds.PROJECT_ADMIN_ROLE, project)))
        .isEqualTo(1);

    disable(owner, grant, null)
        .andExpect(responseSchema("post", "/api/v1/org/action-grants/{grant_id}/revoke", 200))
        .andExpect(jsonPath("$.id").value(grant));

    assertThat(count("select auth_ver from mlaa.organization where name = '직접 허용 조직'"))
        .isGreaterThan(version + 1);
    makeProject(worker, "끈 뒤").andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(jsonPath("$.action_grants[0].state").value("꺼짐"))
        .andExpect(
            jsonPath(
                    "$.effective_actions[?(@.action_id == 'P-PROJECT-CREATE' && @.scope_kind == '조직')]")
                .isEmpty());
    // 줄은 지워지지 않고 끔 줄이 하나 — 근거는 끈 계정의 역할 할당
    assertThat(count("select count(*) from mlaa.account_action_grant where id = '" + grant + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                """
                select count(*) from mlaa.account_action_grant_revocation r
                  join mlaa.role_grant b on b.id = r.basis_grant_id and b.subject_id = r.by_id
                 where r.grant_id = '%s' and r.approval_id is not null
                """
                    .formatted(grant)))
        .isEqualTo(1);
    // 이미 끈 것을 다시 끄면 거부 — 끔은 허용마다 하나
    disable(owner, grant, null).andExpect(status().isUnprocessableContent());
    assertThat(
            count(
                "select count(*) from mlaa.account_action_grant_revocation where grant_id = '"
                    + grant
                    + "'"))
        .isEqualTo(1);
  }

  @Test
  void 조직_전체로_켠_프로젝트_만들기는_내용_보기를_열지_않아_볼_수_없는_프로젝트는_고치지_못한다() throws Exception {
    String others =
        flows
            .body(makeProject(owner, "남이 만든 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    enabled(owner, workerId, null);

    // 새 프로젝트는 만든다. 남의 프로젝트는 목록에도 없고 읽기 · 설정 · 보관 모두 없는 것으로 답한다
    makeProject(worker, "내 프로젝트").andExpect(status().isCreated());
    mvc.perform(get("/api/v1/projects/" + others).cookie(worker)).andExpect(status().isNotFound());
    mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                    "/api/v1/projects/" + others)
                .with(csrf())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"archived\":true,\"ver\":1}")
                .cookie(worker))
        .andExpect(status().isNotFound());
    assertThat(count("select count(*) from mlaa.project where id = '" + others + "' and archived"))
        .isZero();
    JsonNode mine = flows.body(mvc.perform(get("/api/v1/projects").cookie(worker)));
    List<String> names = new ArrayList<>();
    mine.path("items").forEach(item -> names.add(item.path("name").asString()));
    assertThat(names).containsExactly("내 프로젝트");
  }

  @Test
  void 켜기와_끄기와_거부마다_감사_한_줄이_남고_관련_계정으로_거르면_나온다() throws Exception {
    String grant = enabled(owner, workerId, null);
    disable(owner, grant, null).andExpect(status().isOk());
    // 거부: 조직 구성원 역할뿐인 계정이 남에게 켜려 함
    Cookie other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(me(other), ACTION, null), worker))
        .andExpect(status().isForbidden());

    assertThat(
            count(
                """
                select count(*) from mlaa.audit_log
                 where action_id = 'P-GRANT' and target_id = '%s' and decision = '허용'
                   and acc_id = '%s' and basis like '주체=%%'
                """
                    .formatted(grant, me(owner))))
        .as("켜기 한 줄 + 끄기 한 줄(승인 화면 열기의 줄은 대상이 다르다)")
        .isGreaterThanOrEqualTo(2);
    assertThat(
            count(
                """
                select count(*) from mlaa.audit_log
                 where action_id = 'P-GRANT' and decision = '거부' and acc_id = '%s'
                   and reason = '행위_권한_없음'
                """
                    .formatted(workerId)))
        .isEqualTo(1);
    // 감사 보기: 받는 계정으로 거르면 그 계정에 켜고 끈 줄이 나온다
    JsonNode logs =
        flows.body(
            mvc.perform(
                    get("/api/v1/audit-logs")
                        .param("related_account_id", workerId)
                        .param("size", "100")
                        .cookie(owner))
                .andExpect(responseSchema("/api/v1/audit-logs")));
    List<String> targets = new ArrayList<>();
    logs.path("items").forEach(item -> targets.add(item.path("target_id").asString("")));
    assertThat(targets).contains(grant);
  }

  @Test
  void 직접_켤_수_없는_행위는_모두_거부한다() throws Exception {
    List<String> blocked = new ArrayList<>();
    try (Connection connection = dev.mlaa.global.testing.DbAccounts.connectAsAdmin(postgres);
        Statement statement = connection.createStatement();
        ResultSet rows =
            statement.executeQuery("select id from mlaa.action where not direct_ok order by id")) {
      while (rows.next()) {
        blocked.add(rows.getString(1));
      }
    }
    // 발표 전 직접 켤 수 있는 행위는 프로젝트 만들기 하나 — 나머지 60은 못 켠다(승인 · 주인 · 서비스 행위와 프로젝트 설정 · 보관 포함)
    assertThat(blocked).hasSize(60).doesNotContain(ACTION);
    assertThat(blocked)
        .contains(
            "P-PROJECT",
            "P-BASELINE-CHANGE",
            "P-BASELINE-REJECT",
            "P-CANON-SWITCH",
            "P-GRANT",
            "P-APPROVER-GRANT",
            "P-ROLE-WRITE",
            "P-ACCOUNT-ISSUE",
            "P-ACCOUNT-LINK",
            "P-VIEW-CONTENT");
    for (String action : blocked) {
      mvc.perform(
              flows.write("/api/v1/org/action-grants", unapproved(workerId, action, null), owner))
          .andExpect(status().isUnprocessableContent())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    }
    // 없는 행위 · 서비스 범위도 받지 않는다
    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants", unapproved(workerId, "P-NO-SUCH", null), owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants",
                unapproved(workerId, ACTION, null).replace("\"조직\"", "\"서비스\""),
                owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.account_action_grant")).isZero();
    // 행위 사전은 직접 켤 수 있는 행위를 알려 준다
    mvc.perform(get("/api/v1/actions").cookie(owner))
        .andExpect(responseSchema("/api/v1/actions"))
        .andExpect(jsonPath("$.items[?(@.direct_grantable == true)].id").value(ACTION));
  }

  @Test
  void 받는_계정은_같은_조직의_폐기되지_않은_작업_계정이고_자기_계정이_아니다() throws Exception {
    // 소유자 계정에는 켜지 못한다
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(me(owner), ACTION, null), admin))
        .andExpect(status().isUnprocessableContent());
    // 자기 계정에는 켜지 못한다 — 거부 감사가 남는다
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(me(admin), ACTION, null), admin))
        .andExpect(status().isForbidden());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'"
                    + " and acc_id = '"
                    + me(admin)
                    + "' and target_id = '"
                    + me(admin)
                    + "'"))
        .isEqualTo(1);
    // 다른 조직의 계정에는 켜지 못한다
    Cookie stranger = flows.ownerSession("stranger@example.test", "남의 조직");
    Cookie theirs = flows.workSession(stranger, "theirs@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(me(theirs), ACTION, null), owner))
        .andExpect(status().isUnprocessableContent());
    // 폐기한 계정에는 켜지 못한다
    Cookie gone = flows.workSession(owner, "gone@example.test", Seeds.MEMBER_ROLE);
    String goneId = me(gone);
    mvc.perform(flows.write("/api/v1/org/accounts/" + goneId + "/retire", "{}", owner))
        .andExpect(status().isOk());
    mvc.perform(flows.write("/api/v1/org/action-grants", unapproved(goneId, ACTION, null), owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.account_action_grant")).isZero();
  }

  @Test
  void 켜는_사람의_역할_할당_하나가_혼자_덮을_때만_켠다() throws Exception {
    String project =
        flows
            .body(makeProject(owner, "상한 프로젝트 가").andExpect(status().isCreated()))
            .path("id")
            .asString();
    String elsewhere =
        flows
            .body(makeProject(owner, "상한 프로젝트 나").andExpect(status().isCreated()))
            .path("id")
            .asString();
    Cookie target = flows.workSession(owner, "target@example.test", Seeds.MEMBER_ROLE);
    String targetId = me(target);

    // 역할 주기 권한이 없는 계정(조직 구성원 · 그 프로젝트의 프로젝트 관리자)은 켜지 못한다
    flows.grantProjectRole(owner, worker, Seeds.PROJECT_ADMIN_ROLE, project);
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(targetId, ACTION, null), worker))
        .andExpect(status().isForbidden());
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(targetId, ACTION, project), worker))
        .andExpect(status().isForbidden());

    // 역할 주기는 있지만 그 행위가 「남에게 줄 수 있음」에 없으면 켜지 못한다(범위 밖)
    Cookie noCeiling = flows.workSession(owner, "noceiling@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(noCeiling), "조직", null, "P-GRANT", "");
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(targetId, ACTION, null), noCeiling))
        .andExpect(status().isForbidden());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'"
                    + " and reason = '범위_밖' and acc_id = '"
                    + me(noCeiling)
                    + "'"))
        .isEqualTo(1);

    // 할당 둘을 합쳐야 덮이면 켜지 못한다 — 하나는 역할 주기만, 하나는 줄 수 있음만
    giveRole(me(noCeiling), "조직", null, "P-VIEW-META", ACTION);
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(targetId, ACTION, null), noCeiling))
        .andExpect(status().isForbidden());

    // 프로젝트 가의 역할 주기 권한으로는 프로젝트 나 · 조직 전체에 켜지 못한다. 프로젝트 만들기는 조직 범위의 행위라
    // 프로젝트 가에도 켜지 않는다(그 범위로는 뜻이 없는 권한)
    Cookie scoped = flows.workSession(owner, "scoped@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(scoped), "프로젝트", project, "P-GRANT", "P-PROJECT");
    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants", unapproved(targetId, ACTION, elsewhere), scoped))
        .andExpect(status().isForbidden());
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(targetId, ACTION, null), scoped))
        .andExpect(status().isForbidden());
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(targetId, ACTION, project), scoped))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/scope_kind"));
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(targetId, ACTION, project), owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.account_action_grant")).isZero();
  }

  @Test
  void 직접_허용만_가진_계정은_남에게_아무것도_주지_못한다() throws Exception {
    enabled(owner, workerId, null);
    makeProject(worker, "내가 만든 프로젝트").andExpect(status().isCreated());
    Cookie other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    String otherId = me(other);

    // 직접 켠 행위를 남에게 다시 켜지 못한다
    mvc.perform(flows.write("/api/v1/org/action-grants", unapproved(otherId, ACTION, null), worker))
        .andExpect(status().isForbidden());
    // 그 행위가 든 역할도 주지 못한다(직접 허용은 위임의 근거가 되지 못한다)
    UUID maker = Seeds.projectMakerRole(postgres);
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"조직\",\"approval_id\":\"%s\"}"
                    .formatted(otherId, maker, UUID.randomUUID()),
                worker))
        .andExpect(status().isForbidden());
    // 계정 발급에 실어도 같다
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[],\"action_grants\":[{\"action_id\":\"P-PROJECT-CREATE\",\"scope_kind\":\"조직\"}]}",
                worker))
        .andExpect(status().isForbidden());
    assertThat(
            count(
                "select count(*) from mlaa.account_action_grant where subject_id <> '"
                    + workerId
                    + "'"))
        .isZero();
    // 역할 목록의 「내가 줄 수 있음」도 열리지 않는다
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where by_id = '"
                    + workerId
                    + "' and basis_kind = '명시 할당'"))
        .isZero();
  }

  @Test
  void 역할과_직접_둘_다면_온_곳이_둘이고_역할을_회수해도_직접_켠_것은_남는다() throws Exception {
    UUID maker = Seeds.projectMakerRole(postgres);
    String roleGrant =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/role-grants",
                            flows.grantWithApproval(
                                "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"조직\"}"
                                    .formatted(workerId, maker),
                                owner),
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String direct = enabled(owner, workerId, null);

    JsonNode mine = flows.body(mvc.perform(get("/api/v1/me/permissions").cookie(worker)));
    assertThat(texts(mine.path("action_sources").path(ACTION))).containsExactly("역할", "직접");
    assertThat(texts(mine.path("actions")).stream().filter(ACTION::equals)).hasSize(1);
    JsonNode detail =
        flows.body(
            mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
                .andExpect(responseSchema("/api/v1/org/accounts/{account_id}")));
    List<String> sources = new ArrayList<>();
    for (JsonNode line : detail.path("effective_actions")) {
      if (line.path("action_id").asString().equals(ACTION)) {
        line.path("sources")
            .forEach(source ->
                sources.add(
                    source.path("kind").asString() + "=" + source.path("grant_id").asString()));
      }
    }
    assertThat(sources).containsExactly("역할=" + roleGrant, "직접=" + direct);

    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + roleGrant + "/revoke",
                flows.revokeWithApproval(roleGrant, null, owner),
                owner))
        .andExpect(status().isOk());

    makeProject(worker, "역할을 회수한 뒤").andExpect(status().isCreated());
    assertThat(
            texts(
                flows
                    .body(mvc.perform(get("/api/v1/me/permissions").cookie(worker)))
                    .path("action_sources")
                    .path(ACTION)))
        .containsExactly("직접");
  }

  @Test
  void 있는_계정에_켜고_끄는_것은_그_입력에_묶인_승인이_있어야_한다() throws Exception {
    Cookie other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    // 승인이 없으면 거부
    mvc.perform(flows.write("/api/v1/org/action-grants", unapproved(workerId, ACTION, null), owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/org/action-grants", body(workerId, ACTION, null), owner))
        .andExpect(status().isUnprocessableContent());
    // 다른 받는 계정에 묶인 승인으로는 켜지 못한다
    String forOther = approved(owner, me(other), ACTION, null);
    mvc.perform(
            flows.write("/api/v1/org/action-grants", forOther.replace(me(other), workerId), owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.account_action_grant")).isZero();

    String grant = enabled(owner, workerId, null);
    // 끄기도 같다 — 승인 없음 · 켜기의 승인 · 다른 줄의 승인은 거부
    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants/" + grant + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    String otherGrant = enabled(owner, me(other), null);
    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants/" + grant + "/revoke",
                "{\"approval_id\":\""
                    + flows.managementApproval(owner, "직접 허용 끔", otherGrant, null, Map.of())
                    + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.account_action_grant_revocation")).isZero();
  }

  @Test
  void 같은_요청은_한_번만_하고_같은_계정_행위_범위의_켜진_줄은_하나다() throws Exception {
    String request = approved(owner, workerId, ACTION, null);
    String key = UUID.randomUUID().toString();
    String first =
        flows
            .body(
                mvc.perform(keyed("/api/v1/org/action-grants", request, owner, key))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 같은 요청 ID로 다시 — 같은 결과, 새 줄 없음
    mvc.perform(keyed("/api/v1/org/action-grants", request, owner, key))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(first));
    // 새 요청으로 같은 것을 다시 켜면 새 줄을 만들지 않고 켜진 그 줄을 돌려준다
    assertThat(enabled(owner, workerId, null)).isEqualTo(first);
    assertThat(count("select count(*) from mlaa.account_action_grant")).isEqualTo(1);
    // 끈 뒤 다시 켜면 새 줄
    disable(owner, first, null).andExpect(status().isOk());
    String again = enabled(owner, workerId, null);
    assertThat(again).isNotEqualTo(first);
    assertThat(count("select count(*) from mlaa.v_effective_action_grant")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.account_action_grant")).isEqualTo(2);
  }

  @Test
  void 같은_켜기_두_요청이_동시에_와도_켜진_줄은_하나다() throws Exception {
    List<String> requests =
        List.of(approved(owner, workerId, ACTION, null), approved(owner, workerId, ACTION, null));
    CountDownLatch start = new CountDownLatch(1);
    CountDownLatch ready = new CountDownLatch(2);
    List<MockHttpServletResponse> replies = new ArrayList<>();
    try (var pool = Executors.newFixedThreadPool(2)) {
      List<java.util.concurrent.Future<MockHttpServletResponse>> sent = new ArrayList<>();
      for (String request : requests) {
        Callable<MockHttpServletResponse> send =
            () -> {
              ready.countDown();
              start.await();
              return mvc.perform(flows.write("/api/v1/org/action-grants", request, owner))
                  .andReturn()
                  .getResponse();
            };
        sent.add(pool.submit(send));
      }
      try {
        assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
      } finally {
        start.countDown();
      }
      for (var reply : sent) {
        replies.add(reply.get(30, TimeUnit.SECONDS));
      }
    }
    assertThat(replies.stream().map(MockHttpServletResponse::getStatus).toList())
        .containsExactly(201, 201);
    assertThat(count("select count(*) from mlaa.v_effective_action_grant")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.account_action_grant")).isEqualTo(1);
  }

  @Test
  void 켜기와_끄기가_동시에_와도_차례대로_되고_끄기_두_번은_한_번만_된다() throws Exception {
    String grant = enabled(owner, workerId, null);
    String off =
        "{\"approval_id\":\""
            + flows.managementApproval(owner, "직접 허용 끔", grant, null, Map.of())
            + "\"}";
    String offAgain =
        "{\"approval_id\":\""
            + flows.managementApproval(owner, "직접 허용 끔", grant, null, Map.of())
            + "\"}";
    String on = approved(owner, workerId, ACTION, null);
    CountDownLatch start = new CountDownLatch(1);
    CountDownLatch ready = new CountDownLatch(3);
    List<Callable<MockHttpServletResponse>> calls = new ArrayList<>();
    for (String body : List.of(off, offAgain)) {
      calls.add(() -> {
        ready.countDown();
        start.await();
        return mvc.perform(
                flows.write("/api/v1/org/action-grants/" + grant + "/revoke", body, owner))
            .andReturn()
            .getResponse();
      });
    }
    calls.add(() -> {
      ready.countDown();
      start.await();
      return mvc.perform(flows.write("/api/v1/org/action-grants", on, owner))
          .andReturn()
          .getResponse();
    });
    List<Integer> statuses = new ArrayList<>();
    try (var pool = Executors.newFixedThreadPool(3)) {
      List<java.util.concurrent.Future<MockHttpServletResponse>> sent = new ArrayList<>();
      for (var call : calls) {
        sent.add(pool.submit(call));
      }
      try {
        assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
      } finally {
        start.countDown();
      }
      for (var reply : sent) {
        statuses.add(reply.get(30, TimeUnit.SECONDS).getStatus());
      }
    }
    // 끄기 둘 가운데 하나만 된다. 켜기는 끄기보다 먼저면 켜진 그 줄을, 뒤면 새 줄을 돌려준다
    assertThat(statuses.subList(0, 2)).containsExactlyInAnyOrder(200, 422);
    assertThat(statuses.get(2)).isEqualTo(201);
    assertThat(
            count(
                "select count(*) from mlaa.account_action_grant_revocation where grant_id = '"
                    + grant
                    + "'"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.v_effective_action_grant")).isLessThanOrEqualTo(1);
    assertThat(count("select count(*) from mlaa.account_action_grant")).isLessThanOrEqualTo(2);
  }

  @Test
  void 계정_발급에_실린_직접_허용은_같은_검사를_거치고_다시_확인_없이_한_처리로_붙는다() throws Exception {
    String account =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/accounts",
                            "{\"role_grants\":[],\"action_grants\":[{\"action_id\":\"P-PROJECT-CREATE\",\"scope_kind\":\"조직\"}]}",
                            owner))
                    .andExpect(responseSchema("post", "/api/v1/org/accounts", 201)))
            .path("id")
            .asString();
    // 조직 구성원 역할 할당 하나 + 직접 허용 하나 — 근거는 소유자 계정의 주인 역할 할당, 승인 칸은 빔
    assertThat(
            count(
                """
                select count(*) from mlaa.account_action_grant d
                  join mlaa.role_grant b on b.id = d.basis_grant_id and b.subject_id = d.by_id
                 where d.subject_id = '%s' and d.action_id = 'P-PROJECT-CREATE' and d.scope_kind = '조직'
                   and d.by_id = '%s' and b.role_class = '주인' and b.basis_kind = '가입'
                   and d.approval_id is null and d.same_person = false
                """
                    .formatted(account, me(owner))))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where subject_id = '"
                    + account
                    + "' and basis_kind = '명시 할당'"))
        .isEqualTo(1);
    // 감사: 발급 한 줄 · 역할 할당 한 줄 · 직접 허용 한 줄
    String direct =
        text("select id from mlaa.account_action_grant where subject_id = '" + account + "'");
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '허용'"
                    + " and target_id = '"
                    + direct
                    + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-ACCOUNT-ISSUE'"
                    + " and decision = '허용' and target_id = '"
                    + account
                    + "'"))
        .isEqualTo(1);
    // 연결 전에는 효력이 없다
    mvc.perform(get("/api/v1/org/accounts/" + account).cookie(owner))
        .andExpect(responseSchema("/api/v1/org/accounts/{account_id}"))
        .andExpect(jsonPath("$.action_grants[0].state").value("효력 없음"))
        .andExpect(jsonPath("$.effective_actions").isEmpty());

    // 직접 켤 수 없는 행위를 실으면 계정도 만들어지지 않는다
    long accounts = count("select count(*) from mlaa.account");
    long grants = count("select count(*) from mlaa.role_grant");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[],\"action_grants\":[{\"action_id\":\"P-PROJECT-CREATE\",\"scope_kind\":\"조직\"},{\"action_id\":\"P-BASELINE-CHANGE\",\"scope_kind\":\"조직\"}]}",
                owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/action_grants/1/action_id"));
    // 위임 상한 밖이면 계정도 만들어지지 않는다 — 발급 · 역할 주기는 있지만 그 행위를 줄 수 없는 계정
    Cookie issuer = flows.workSession(owner, "issuer@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(issuer), "조직", null, "P-ACCOUNT-ISSUE,P-GRANT,P-VIEW-META", "");
    long before = count("select count(*) from mlaa.account");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[],\"action_grants\":[{\"action_id\":\"P-PROJECT-CREATE\",\"scope_kind\":\"조직\"}]}",
                issuer))
        .andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.account")).isEqualTo(before);
    assertThat(before).isEqualTo(accounts + 1);
    assertThat(count("select count(*) from mlaa.account_action_grant")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.role_grant")).isGreaterThan(grants);
  }

  @Test
  void 연결을_끊거나_계정을_폐기하면_줄은_남고_효력만_없다() throws Exception {
    String grant = enabled(owner, workerId, null);
    mvc.perform(get("/api/v1/me/permissions").cookie(worker))
        .andExpect(jsonPath("$.action_sources['P-PROJECT-CREATE'][0]").value("직접"));

    mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/unlink", "{}", owner))
        .andExpect(status().isOk());

    // 끔 줄을 만들지 않는다 — 줄은 그대로이고 판정이 거부한다
    assertThat(count("select count(*) from mlaa.account_action_grant_revocation")).isZero();
    assertThat(
            count("select count(*) from mlaa.v_effective_action_grant where id = '" + grant + "'"))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(jsonPath("$.action_grants[0].state").value("효력 없음"))
        .andExpect(jsonPath("$.effective_actions").isEmpty());

    // 다시 연결: 연결하는 사람이 그 계정의 직접 허용을 모두 켤 수 있어야 한다
    Cookie linker = flows.workSession(owner, "linker@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(linker), "조직", null, "P-ACCOUNT-LINK,P-GRANT,P-VIEW-META", "");
    String member =
        text("select mem_id from mlaa.account_link where acc_id = '" + workerId + "' limit 1");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + workerId + "/link",
                "{\"member_id\":\"" + member + "\"}",
                linker))
        .andExpect(status().isForbidden());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-ACCOUNT-LINK'"
                    + " and decision = '거부' and reason = '범위_밖' and acc_id = '"
                    + me(linker)
                    + "'"))
        .isEqualTo(1);
    // 소유자는 다시 연결한다 — 직접 허용은 그대로 살아난다
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + workerId + "/link",
                "{\"member_id\":\"" + member + "\"}",
                owner))
        .andExpect(status().isCreated());
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(jsonPath("$.action_grants[0].state").value("켜짐"));

    // 폐기하면 다시 효력이 없다
    mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/retire", "{}", owner))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(jsonPath("$.action_grants[0].state").value("효력 없음"));
    assertThat(count("select count(*) from mlaa.account_action_grant_revocation")).isZero();
  }

  @Test
  void 다른_조직의_직접_허용은_보이지도_꺼지지도_않는다() throws Exception {
    String grant = enabled(owner, workerId, null);
    Cookie stranger = flows.ownerSession("stranger@example.test", "남의 조직");

    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants/" + grant + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(stranger))
        .andExpect(status().isNotFound());
    assertThat(count("select count(*) from mlaa.account_action_grant_revocation")).isZero();
    // 남의 조직에서 같은 일을 해도 서로의 줄에 닿지 않는다
    Cookie theirs = flows.workSession(stranger, "theirs@example.test", Seeds.MEMBER_ROLE);
    String theirGrant = enabled(stranger, me(theirs), null);
    assertThat(
            count(
                "select count(distinct org_id) from mlaa.account_action_grant where id in ('"
                    + grant
                    + "', '"
                    + theirGrant
                    + "')"))
        .isEqualTo(2);
    disable(owner, theirGrant, null).andExpect(status().isNotFound());
  }

  @Test
  void 역할_주기_권한이_없는_호출자에게는_대상이_있든_없든_같은_거부가_간다() throws Exception {
    String project =
        flows
            .body(makeProject(owner, "가릴 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    Cookie other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    String grant = enabled(owner, me(other), null);
    String nothing = UUID.randomUUID().toString();

    // 켜기 — 있는 계정 · 없는 계정 · 소유자 계정 · 못 켜는 행위 · 없는 행위 · 있는 프로젝트 · 없는 프로젝트
    List<String> bodies =
        List.of(
            unapproved(me(other), ACTION, null),
            unapproved(nothing, ACTION, null),
            unapproved(me(owner), ACTION, null),
            unapproved(me(other), "P-BASELINE-CHANGE", null),
            unapproved(me(other), "P-NO-SUCH", null),
            unapproved(me(other), ACTION, project),
            unapproved(me(other), ACTION, nothing));
    List<String> replies = new ArrayList<>();
    for (String body : bodies) {
      MockHttpServletResponse reply =
          mvc.perform(flows.write("/api/v1/org/action-grants", body, worker))
              .andReturn()
              .getResponse();
      JsonNode problem =
          tools.jackson.databind.json.JsonMapper.builder()
              .build()
              .readTree(reply.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
      replies.add(
          reply.getStatus()
              + " "
              + problem.path("type").asString()
              + " "
              + problem.path("detail").asString(""));
    }
    assertThat(replies).hasSize(7);
    assertThat(replies.stream().distinct().toList())
        .containsExactly(replies.get(0))
        .allSatisfy(reply -> assertThat(reply).startsWith("403 "));

    // 끄기 — 있는 줄과 없는 줄
    List<String> revokes = new ArrayList<>();
    for (String id : List.of(grant, nothing)) {
      MockHttpServletResponse reply =
          mvc.perform(
                  flows.write(
                      "/api/v1/org/action-grants/" + id + "/revoke",
                      "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                      worker))
              .andReturn()
              .getResponse();
      JsonNode problem =
          tools.jackson.databind.json.JsonMapper.builder()
              .build()
              .readTree(reply.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
      revokes.add(reply.getStatus() + " " + problem.path("type").asString());
    }
    assertThat(revokes.get(0)).startsWith("403 ").isEqualTo(revokes.get(1));
    // 권한이 있는 소유자에게는 없는 프로젝트 · 없는 줄을 가려 알려 준다
    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(me(other), ACTION, nothing), owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants/" + nothing + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                owner))
        .andExpect(status().isNotFound());
  }

  @Test
  void 업무_계정_만들기에_쓰는_연산을_권한_없는_계정이_직접_부르면_거부한다() throws Exception {
    long accounts = count("select count(*) from mlaa.account");
    // 조직 구성원 역할뿐인 계정 — 발급 · 연결 · 켜기 어느 것도 못 한다
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}],\"action_grants\":[{\"action_id\":\"P-PROJECT-CREATE\",\"scope_kind\":\"조직\"}]}"
                    .formatted(Seeds.MEMBER_ROLE),
                worker))
        .andExpect(status().isForbidden());
    String loose =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/org/accounts", "{\"role_grants\":[]}", owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String member =
        text("select mem_id from mlaa.account_link where acc_id = '" + workerId + "' limit 1");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + loose + "/link",
                "{\"member_id\":\"" + member + "\"}",
                worker))
        .andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.account")).isEqualTo(accounts + 1);
    assertThat(count("select count(*) from mlaa.account_action_grant")).isZero();
    assertThat(count("select count(*) from mlaa.account_link where acc_id = '" + loose + "'"))
        .isZero();
  }

  @Test
  void 끈_뒤_같은_요청_번호로_켜기를_다시_보내면_처음_결과를_돌려주고_새_줄은_없다() throws Exception {
    String request = approved(owner, workerId, ACTION, null);
    String key = UUID.randomUUID().toString();
    String first =
        flows
            .body(
                mvc.perform(keyed("/api/v1/org/action-grants", request, owner, key))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    disable(owner, first, null).andExpect(status().isOk());

    // 같은 요청은 처음 결과다 — 꺼진 그 줄의 ID가 돌아오고 다시 켜지지 않는다(지금 상태는 계정 상세가 알려 준다)
    mvc.perform(keyed("/api/v1/org/action-grants", request, owner, key))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(first));
    assertThat(count("select count(*) from mlaa.account_action_grant")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.v_effective_action_grant")).isZero();
    makeProject(worker, "다시 보낸 뒤").andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(jsonPath("$.action_grants[0].state").value("꺼짐"));
  }

  @Test
  void 보류된_구성원의_직접_허용은_줄이_남고_효력이_없다() throws Exception {
    enabled(owner, workerId, null);
    Seeds.run(
        postgres,
        "update mlaa.member set held_at = now() where id = (select mem_id from mlaa.account_link"
            + " where acc_id = '"
            + workerId
            + "' and unlinked_at is null)");

    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(jsonPath("$.action_grants[0].state").value("효력 없음"))
        .andExpect(jsonPath("$.effective_actions").isEmpty());
    assertThat(makeProject(worker, "보류 중").andReturn().getResponse().getStatus()).isIn(401, 403);
    assertThat(count("select count(*) from mlaa.project where name = '보류 중'")).isZero();
    assertThat(count("select count(*) from mlaa.v_effective_action_grant")).isEqualTo(1);
  }

  @Test
  void 보관한_역할의_할당은_켜는_근거가_되지_못한다() throws Exception {
    Cookie granter = flows.workSession(owner, "granter@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(granter), "조직", null, "P-GRANT,P-VIEW-META", ACTION);
    String first = enabled(granter, workerId, null);
    disable(granter, first, null).andExpect(status().isOk());

    Seeds.run(
        postgres,
        "update mlaa.access_role set archived_at = now() where id in (select role_id from"
            + " mlaa.role_grant where subject_id = '"
            + me(granter)
            + "' and role_id <> '"
            + Seeds.MEMBER_ROLE
            + "')");

    mvc.perform(
            flows.write("/api/v1/org/action-grants", unapproved(workerId, ACTION, null), granter))
        .andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.v_effective_action_grant")).isZero();
  }

  @Test
  void 역할_주기_권한이_있으면_자기_계정에_켜진_직접_허용도_끈다() throws Exception {
    // 켜는 것은 자기 계정에 못 하지만, 끄는 것은 역할 할당 회수와 같이 역할 주기 권한과 범위만 본다
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    String grant = enabled(owner, me(admin), null);

    disable(admin, grant, null).andExpect(status().isOk());

    assertThat(
            count(
                "select count(*) from mlaa.account_action_grant_revocation where grant_id = '"
                    + grant
                    + "' and by_id = '"
                    + me(admin)
                    + "'"))
        .isEqualTo(1);
  }

  @Test
  void 근거가_된_역할_할당이_회수돼도_직접_허용은_그대로_유효하다() throws Exception {
    Cookie granter = flows.workSession(owner, "granter@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(granter), "조직", null, "P-GRANT,P-VIEW-META", ACTION);
    String grant = enabled(granter, workerId, null);
    String basis =
        text("select basis_grant_id from mlaa.account_action_grant where id = '" + grant + "'");

    // 켠 사람의 근거 할당을 회수한다 — 직접 허용에는 끔 줄이 생기지 않고 효력도 그대로다
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + basis + "/revoke",
                flows.revokeWithApproval(basis, null, owner),
                owner))
        .andExpect(status().isOk());

    assertThat(count("select count(*) from mlaa.account_action_grant_revocation")).isZero();
    mvc.perform(get("/api/v1/org/accounts/" + workerId).cookie(owner))
        .andExpect(jsonPath("$.action_grants[0].state").value("켜짐"))
        .andExpect(jsonPath("$.action_grants[0].basis_grant_id").value(basis));
    makeProject(worker, "근거가 회수된 뒤").andExpect(status().isCreated());
    // 근거를 잃은 사람은 더 켜지도, 자기가 켠 것을 끄지도 못한다 — 소유자가 끈다
    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants/" + grant + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                granter))
        .andExpect(status().isForbidden());
    disable(owner, grant, null).andExpect(status().isOk());
  }

  @Test
  void 프로젝트_구성원_목록은_역할_할당만_싣고_직접_켠_행위는_섞지_않는다() throws Exception {
    String project =
        flows
            .body(makeProject(owner, "구성원 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 내용 보기를 직접 켤 수 있게 된 뒤를 미리 본다 — 기준 자료 값과 줄을 시험이 직접 넣는다
    Seeds.run(
        postgres,
        """
        update mlaa.action set direct_ok = true where id = 'P-VIEW-CONTENT';
        insert into mlaa.account_action_grant (id, org_id, subject_id, subject_kind, action_id, scope_kind,
          scope_prj_id, by_id, basis_grant_id, basis_judged_ver, at, same_person)
        select gen_random_uuid(), g.org_id, '%1$s', '작업', 'P-VIEW-CONTENT', '프로젝트', '%2$s', g.subject_id,
          g.id, 1, now(), false
        from mlaa.role_grant g where g.subject_id = '%3$s' and g.role_class = '주인';
        """
            .formatted(workerId, project, me(owner)));

    // 직접 켠 내용 보기로 그 프로젝트는 보인다
    mvc.perform(get("/api/v1/projects/" + project).cookie(worker)).andExpect(status().isOk());
    JsonNode members =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/members").cookie(owner))
                .andExpect(responseSchema("/api/v1/projects/{project_id}/members")));
    assertThat(members.path("items").size()).isPositive();
    for (JsonNode item : members.path("items")) {
      assertThat(item.path("role_id").isString()).isTrue();
      assertThat(item.path("id").asString()).isNotEqualTo(workerId);
    }
  }

  private ResultActions archive(Cookie session, String project, int version) throws Exception {
    return mvc.perform(
        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                "/api/v1/projects/" + project)
            .with(csrf())
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"archived\":true,\"ver\":" + version + "}")
            .cookie(session));
  }

  @Test
  void 프로젝트_만들기만_가진_계정은_조회자로_들어간_프로젝트의_설정과_보관을_하지_못한다() throws Exception {
    String others =
        flows
            .body(makeProject(owner, "남의 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    enabled(owner, workerId, null);
    flows.grantProjectRole(owner, worker, Seeds.VIEWER_ROLE, others);

    // 보이지만(조회자) 설정 · 보관은 거부 — 만들기 권한은 그 프로젝트의 권한이 아니다
    mvc.perform(get("/api/v1/projects/" + others).cookie(worker)).andExpect(status().isOk());
    archive(worker, others, 1).andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.project where id = '" + others + "' and archived"))
        .isZero();
    mvc.perform(get("/api/v1/me/permissions").param("project_id", others).cookie(worker))
        .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT')]").isEmpty())
        .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT-CREATE')]").isNotEmpty());
    // 편집자로 들어가도 같다
    flows.grantProjectRole(owner, worker, Seeds.PROJECT_MEMBER_ROLE, others);
    archive(worker, others, 1).andExpect(status().isForbidden());

    // 자기가 만든 프로젝트는 프로젝트 관리자를 받아 다룬다
    String mine =
        flows
            .body(makeProject(worker, "내가 만든 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    archive(worker, mine, 1).andExpect(status().isOk());
    assertThat(count("select count(*) from mlaa.project where id = '" + mine + "' and archived"))
        .isEqualTo(1);
  }

  @Test
  void 소유자와_조직_관리자는_지금처럼_새_프로젝트를_만들고_모든_프로젝트의_설정과_보관을_한다() throws Exception {
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    String byOwner =
        flows
            .body(makeProject(owner, "소유자의 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    String byAdmin =
        flows
            .body(makeProject(admin, "관리자의 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    enabled(owner, workerId, null);
    String byWorker =
        flows
            .body(makeProject(worker, "업무 계정의 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();

    // 조직 범위로 설정 · 보관을 가진 계정은 남이 만든 프로젝트도 다룬다
    archive(owner, byAdmin, 1).andExpect(status().isOk());
    archive(owner, byWorker, 1).andExpect(status().isOk());
    archive(admin, byOwner, 1).andExpect(status().isOk());
    // 두 행위가 모두 유효 권한에 있다
    for (Cookie session : List.of(owner, admin)) {
      mvc.perform(get("/api/v1/me/permissions").cookie(session))
          .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT')]").isNotEmpty())
          .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT-CREATE')]").isNotEmpty());
    }
    // 감사: 만들기는 만들기 행위로, 보관은 설정 · 보관 행위로 남는다
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-PROJECT-CREATE'"
                    + " and decision = '허용' and target_id = '"
                    + byWorker
                    + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-PROJECT' and decision = '허용'"
                    + " and target_id = '"
                    + byWorker
                    + "'"))
        .isEqualTo(1);
  }

  @Test
  void 계정_폐기와_연결_끊기는_대상이_가진_권한을_내가_전부_줄_수_있을_때만_한다() throws Exception {
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    String adminId = me(admin);
    // 발급 · 연결만 가진 좁은 역할 — 역할 주기 권한이 없어 어떤 업무 계정도 폐기 · 끊기를 못 한다
    Cookie clerk = flows.workSession(owner, "clerk@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(clerk), "조직", null, "P-ACCOUNT-ISSUE,P-ACCOUNT-LINK,P-VIEW-META", "");

    mvc.perform(flows.write("/api/v1/org/accounts/" + adminId + "/unlink", "{}", clerk))
        .andExpect(status().isForbidden());
    mvc.perform(flows.write("/api/v1/org/accounts/" + adminId + "/retire", "{}", clerk))
        .andExpect(status().isForbidden());
    mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/retire", "{}", clerk))
        .andExpect(status().isForbidden());
    assertThat(
            count(
                "select count(*) from mlaa.account where id in ('"
                    + adminId
                    + "', '"
                    + workerId
                    + "') and retired_at is not null"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.account_link where acc_id = '"
                    + adminId
                    + "' and unlinked_at is not null"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부' and reason = '범위_밖'"
                    + " and acc_id = '"
                    + me(clerk)
                    + "' and action_id in ('P-ACCOUNT-LINK', 'P-ACCOUNT-ISSUE')"))
        .isEqualTo(3);

    // 역할 주기는 있지만 직접 켠 권한을 줄 수 없는 계정은 그 권한을 가진 계정을 끊지 못한다
    enabled(owner, workerId, null);
    Cookie half = flows.workSession(owner, "half@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(half), "조직", null, "P-ACCOUNT-ISSUE,P-ACCOUNT-LINK,P-GRANT,P-VIEW-META", "");
    mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/unlink", "{}", half))
        .andExpect(status().isForbidden());

    // 조직 관리자 · 소유자는 지금처럼 한다
    mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/unlink", "{}", admin))
        .andExpect(status().isOk());
    mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/retire", "{}", admin))
        .andExpect(status().isOk());
    mvc.perform(flows.write("/api/v1/org/accounts/" + adminId + "/retire", "{}", owner))
        .andExpect(status().isOk());
  }

  @Test
  void 프로젝트_범위로_설정과_보관을_담은_조직_역할은_그_프로젝트만_다루고_새_프로젝트는_만들지_못한다() throws Exception {
    String project =
        flows
            .body(makeProject(owner, "맡긴 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    giveRole(workerId, "프로젝트", project, "P-PROJECT,P-VIEW-CONTENT", "");

    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(worker))
        .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT')]").isNotEmpty())
        .andExpect(jsonPath("$.actions[?(@ == 'P-PROJECT-CREATE')]").isEmpty());
    makeProject(worker, "새 프로젝트").andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.project")).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-PROJECT-CREATE'"
                    + " and decision = '거부' and acc_id = '"
                    + workerId
                    + "'"))
        .isEqualTo(1);
    // 받은 프로젝트의 보관은 한다
    archive(worker, project, 1).andExpect(status().isOk());
  }

  @Test
  void 조직_범위와_프로젝트_범위_할당을_함께_가진_계정은_둘을_각각_덮을_때만_폐기한다() throws Exception {
    String project =
        flows
            .body(makeProject(owner, "함께 가진 프로젝트").andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 대상: 조직 범위 역할(팀 관리) + 프로젝트 범위 역할(조회자)
    giveRole(workerId, "조직", null, "P-TEAM-WRITE,P-VIEW-META", "");
    flows.grantProjectRole(owner, worker, Seeds.VIEWER_ROLE, project);
    String viewerActions =
        text(
            "select string_agg(action_id, ',' order by action_id) from mlaa.role_allowed_action"
                + " where role_id = '"
                + Seeds.VIEWER_ROLE
                + "' and ver = 1");
    String manage = "P-ACCOUNT-ISSUE,P-ACCOUNT-LINK,P-GRANT,P-VIEW-META";

    // 프로젝트 쪽(조회자)만 줄 수 있는 계정 · 조직 쪽(팀 관리)만 줄 수 있는 계정 — 둘 다 폐기하지 못한다
    Cookie projectSide = flows.workSession(owner, "project-side@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(projectSide), "조직", null, manage, viewerActions);
    Cookie orgSide = flows.workSession(owner, "org-side@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(orgSide), "조직", null, manage, "P-TEAM-WRITE,P-VIEW-META");
    for (Cookie half : List.of(projectSide, orgSide)) {
      mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/retire", "{}", half))
          .andExpect(status().isForbidden());
      mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/unlink", "{}", half))
          .andExpect(status().isForbidden());
    }
    assertThat(
            count(
                "select count(*) from mlaa.account where id = '"
                    + workerId
                    + "' and retired_at is not null"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부' and reason = '범위_밖'"
                    + " and target_id = '"
                    + workerId
                    + "'"))
        .isEqualTo(4);

    // 할당 둘로 조직 쪽과 프로젝트 쪽을 각각 덮는 계정은 폐기한다(대상의 할당 하나하나를 내 할당 하나가 덮으면 된다)
    Cookie both = flows.workSession(owner, "both@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(both), "조직", null, manage, viewerActions);
    giveRole(me(both), "조직", null, "P-GRANT,P-VIEW-META", "P-TEAM-WRITE,P-VIEW-META");
    mvc.perform(flows.write("/api/v1/org/accounts/" + workerId + "/retire", "{}", both))
        .andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.account where id = '"
                    + workerId
                    + "' and retired_at is not null"))
        .isEqualTo(1);
  }

  @Test
  void 남의_계정에_켜진_직접_허용은_내가_그_권한을_켤_수_있을_때만_끈다() throws Exception {
    String grant = enabled(owner, workerId, null);
    // 역할 주기는 있지만 프로젝트 만들기를 줄 수 없는 계정
    Cookie half = flows.workSession(owner, "half@example.test", Seeds.MEMBER_ROLE);
    giveRole(me(half), "조직", null, "P-GRANT,P-VIEW-META", "");

    mvc.perform(
            flows.write(
                "/api/v1/org/action-grants/" + grant + "/revoke",
                "{\"approval_id\":\"" + UUID.randomUUID() + "\"}",
                half))
        .andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.account_action_grant_revocation")).isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-GRANT' and decision = '거부'"
                    + " and reason = '범위_밖' and target_id = '"
                    + grant
                    + "'"))
        .isEqualTo(1);

    // 조직 관리자는 끈다 — 근거는 덮는 그 할당
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    disable(admin, grant, null).andExpect(status().isOk());
    assertThat(
            count(
                """
                select count(*) from mlaa.account_action_grant_revocation r
                  join mlaa.role_grant b on b.id = r.basis_grant_id and b.subject_id = r.by_id
                 where r.grant_id = '%s' and b.role_id = '%s'
                """
                    .formatted(grant, Seeds.ORG_ADMIN_ROLE)))
        .isEqualTo(1);
  }
}
