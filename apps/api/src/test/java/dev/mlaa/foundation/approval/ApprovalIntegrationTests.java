package dev.mlaa.foundation.approval;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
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

/** 요구 승인 — 승인 화면을 열 때의 도전값에 대한, 그 사람의 패스키 서명일 때만 승인된다. 승인된 버전은 직접 고치지 못한다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ApprovalIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private ClientPlatform adminDevice;
  private ClientPlatform ownerDevice;
  private String project;
  private String area;
  private String record;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    ownerDevice = flows.lastDevice();
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"승인 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 제품 기본 역할에서 승인은 승인자 역할에만 있다 — 만든 사람(프로젝트 관리자)에게 따로 준다
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
    record =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records", requirement("첫 요구"), admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private String requirement(String title) {
    return """
    {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보","req.group":"%s",
     "req.order":1}}
    """
        .formatted(title, area);
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private ResultActions open(Cookie session, int version) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/approval-challenges",
            "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":%d}"
                .formatted(record, version),
            session));
  }

  private ResultActions approve(Cookie session, JsonNode challenge, ClientPlatform device)
      throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/approvals",
            "{\"challenge_id\":\"%s\",\"credential\":%s}"
                .formatted(
                    challenge.path("id").asString(),
                    flows.assertion(device, challenge.path("public_key"))),
            session));
  }

  @Test
  void 패스키를_다시_확인하면_그_버전이_승인되고_승인된_버전은_직접_고치지_못한다() throws Exception {
    JsonNode challenge =
        flows.body(
            open(admin, 1)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isString())
                .andExpect(jsonPath("$.expires_at").isString())
                .andExpect(jsonPath("$.public_key.userVerification").value("required")));

    approve(admin, challenge, adminDevice)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").isString())
        .andExpect(jsonPath("$.approved_at").isString())
        .andExpect(jsonPath("$.self_approval").value(true));

    mvc.perform(
            get("/api/v1/projects/" + project + "/requirements").param("state", "승인").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1));
    mvc.perform(
            get("/api/v1/projects/" + project + "/requirements").param("state", "초안").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.state").value("승인"))
        .andExpect(jsonPath("$.approved_version").value(1));
    mvc.perform(get("/api/v1/records/" + record + "/versions").cookie(admin))
        .andExpect(jsonPath("$.items[0].approved").value(true));
    mvc.perform(get("/api/v1/approvals").param("target_id", record).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].target_ver").value(1))
        .andExpect(jsonPath("$.items[0].same_person").value(true))
        .andExpect(jsonPath("$.items[0].action_id").value("P-BASELINE-CHANGE"));
    // 승인 목록의 찾기 · 정렬 · 쪽은 서버가 처리하고, 받지 않는 조건은 거부한다
    mvc.perform(
            get("/api/v1/approvals")
                .param("target_id", record)
                .param("q", "baseline")
                .cookie(admin))
        .andExpect(jsonPath("$.total").value(1));
    mvc.perform(
            get("/api/v1/approvals").param("target_id", record).param("q", "없는 글자").cookie(admin))
        .andExpect(jsonPath("$.total").value(0))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(
            get("/api/v1/approvals")
                .param("target_id", record)
                .param("sort", "-target_ver")
                .param("page", "2")
                .param("size", "25")
                .cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.page").value(2))
        .andExpect(jsonPath("$.size").value(25))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(
            get("/api/v1/approvals")
                .param("target_id", record)
                .param("sort", "method")
                .cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            get("/api/v1/approvals")
                .param("target_id", record)
                .param("filter", "x:eq:y")
                .cookie(admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                requirement("승인 뒤 직접 고침").replace("{\"kind\":\"요구\",", "{\"base_version\":1,"),
                admin))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.approval_challenge where used_at is not null"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-BASELINE-CHANGE' and decision = '허용'"))
        .isEqualTo(2);
    // 같은 도전값과 같은 서명을 다시 내도, 다시 열어도 승인은 한 번이다
    approve(admin, challenge, adminDevice).andExpect(status().isUnprocessableContent());
    open(admin, 1).andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.approval where action_id = 'P-BASELINE-CHANGE'"))
        .isEqualTo(1);
  }

  @Test
  void 화면을_연_뒤_기록이_바뀌었으면_승인되지_않는다() throws Exception {
    JsonNode challenge = flows.body(open(admin, 1).andExpect(status().isCreated()));
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                requirement("그 사이 고침")
                    .replace("{\"kind\":\"요구\",", "{\"base_version\":1,")
                    .replace("\"field_values\":{", "\"field_values\":{\"req.driver\":false,"),
                admin))
        .andExpect(status().isOk());

    approve(admin, challenge, adminDevice).andExpect(status().isConflict());
    // 낡은 버전으로는 화면도 열리지 않는다
    open(admin, 1).andExpect(status().isConflict());

    assertThat(count("select count(*) from mlaa.approval where action_id = 'P-BASELINE-CHANGE'"))
        .isZero();
    assertThat(count("select count(*) from mlaa.record_version where approval_id is not null"))
        .isZero();
  }

  @Test
  void 다른_사람의_패스키나_다른_사람이_연_도전값으로는_승인되지_않는다() throws Exception {
    Cookie second = flows.workSession(owner, "second@example.test", Seeds.ORG_ADMIN_ROLE);
    ClientPlatform secondDevice = flows.lastDevice();
    String secondAccount =
        flows.body(mvc.perform(get("/api/v1/me").cookie(second))).path("id").asString();
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(
                    """
                    {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
                    """
                        .formatted(secondAccount, Seeds.PROJECT_ADMIN_ROLE, project),
                    owner),
                owner))
        .andExpect(status().isCreated());
    flows.grantApprover(postgres, second, project);

    JsonNode challenge = flows.body(open(admin, 1).andExpect(status().isCreated()));
    // 내가 연 도전값에 남의 패스키로 서명한 것
    approve(admin, challenge, secondDevice).andExpect(status().isUnprocessableContent());
    // 남이 연 도전값을 내 세션으로 내는 것
    JsonNode theirs = flows.body(open(second, 1).andExpect(status().isCreated()));
    approve(admin, theirs, adminDevice).andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.approval where action_id = 'P-BASELINE-CHANGE'"))
        .isZero();

    // 다른 사람이 자기 패스키로 승인하면 자기 승인이 아니다
    approve(second, theirs, secondDevice)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.self_approval").value(false));
  }

  @Test
  void 발급에는_승인자_역할을_붙이지_않고_소유자_계정은_직접_승인한다() throws Exception {
    // 승인 전용 역할은 같은 패스키를 다시 확인하는 역할 주기로만 준다 — 발급에 붙이면 받지 않고 계정도 생기지 않는다
    long accounts = count("select count(*) from mlaa.account");
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts",
                "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"프로젝트\",\"scope_project_id\":\"%s\"}]}"
                    .formatted(Seeds.APPROVER_ROLE, project),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/role_grants/0/role_id"));
    assertThat(count("select count(*) from mlaa.account")).isEqualTo(accounts);

    // 소유자 계정은 조직의 루트 — 승인 행위를 직접 하고, 승인 기록에 그대로 남는다
    JsonNode challenge = flows.body(open(owner, 1).andExpect(status().isCreated()));
    approve(owner, challenge, ownerDevice)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.self_approval").value(false));
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.state").value("승인"))
        .andExpect(jsonPath("$.approved_version").value(1));
  }

  @Test
  void 요청자_승인자_허용을_끄면_자기가_쓴_것은_승인하지_못하고_다른_사람은_승인한다() throws Exception {
    // 켜져 있을 때 연 화면도 실행 직전에 다시 본다
    JsonNode opened = flows.body(open(admin, 1).andExpect(status().isCreated()));
    Seeds.run(
        postgres,
        """
        insert into mlaa.org_policy_version (org_id, ver, selfapprove, session_ttl, idle_ttl, groupview, conn_kinds)
        select org_id, ver + 1, false, session_ttl, idle_ttl, groupview, conn_kinds
          from mlaa.org_policy_version order by ver desc limit 1;
        """);
    approve(admin, opened, adminDevice)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    open(admin, 1).andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.approval where action_id = 'P-BASELINE-CHANGE'"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-BASELINE-CHANGE'"
                    + " and decision = '거부' and target_id = '"
                    + record
                    + "'"))
        .isGreaterThanOrEqualTo(2);

    // 쓴 사람이 아닌 사람은 그대로 승인한다
    JsonNode theirs = flows.body(open(owner, 1).andExpect(status().isCreated()));
    approve(owner, theirs, ownerDevice)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.self_approval").value(false));
  }

  /** 프로젝트 관리자 역할과 승인자 역할을 받은 둘째 사람 — 기록을 고치고 승인할 수 있다 */
  private Cookie secondEditor() throws Exception {
    Cookie second = flows.workSession(owner, "second@example.test", Seeds.ORG_ADMIN_ROLE);
    String secondAccount =
        flows.body(mvc.perform(get("/api/v1/me").cookie(second))).path("id").asString();
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(
                    """
                    {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
                    """
                        .formatted(secondAccount, Seeds.PROJECT_ADMIN_ROLE, project),
                    owner),
                owner))
        .andExpect(status().isCreated());
    flows.grantApprover(postgres, second, project);
    return second;
  }

  private void turnSelfApprovalOff() throws Exception {
    Seeds.run(
        postgres,
        """
        insert into mlaa.org_policy_version (org_id, ver, selfapprove, session_ttl, idle_ttl, groupview, conn_kinds)
        select org_id, ver + 1, false, session_ttl, idle_ttl, groupview, conn_kinds
          from mlaa.org_policy_version order by ver desc limit 1;
        """);
  }

  @Test
  void 남이_한_글자만_고친_뒤에도_앞_판을_쓴_사람은_정책이_꺼져_있으면_승인하지_못한다() throws Exception {
    // 판 1은 admin이 썼고, 둘째 사람이 제목만 고쳐 판 2를 만든다 — 지금 판을 쓴 사람은 둘째 사람이다
    Cookie second = secondEditor();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                requirement("첫 요구.").replace("{\"kind\":\"요구\",", "{\"base_version\":1,"),
                second))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(2));
    turnSelfApprovalOff();

    // 승인 범위(마지막 승인본 다음 판 ~ 지금 판)에 자기가 쓴 판이 있으면 둘 다 자기 승인이다
    open(admin, 2)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    open(second, 2).andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.approval where action_id = 'P-BASELINE-CHANGE'"))
        .isZero();

    // 그 범위에 쓴 판이 없는 사람은 승인한다
    JsonNode theirs = flows.body(open(owner, 2).andExpect(status().isCreated()));
    approve(owner, theirs, ownerDevice)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.self_approval").value(false));

    // 승인본 다음 판부터 다시 센다 — 승인된 판 2 뒤에는 아무도 쓰지 않았다
    assertThat(
            count(
                "select count(*) from mlaa.record_version v where v.rec_id = '"
                    + record
                    + "' and v.approval_id is not null"))
        .isEqualTo(1);
  }

  @Test
  void 남이_한_글자만_고친_뒤_앞_판을_쓴_사람이_승인하면_정책이_켜져_있을_때_자기_승인으로_남는다() throws Exception {
    Cookie second = secondEditor();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                requirement("첫 요구.").replace("{\"kind\":\"요구\",", "{\"base_version\":1,"),
                second))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(2));

    JsonNode challenge = flows.body(open(admin, 2).andExpect(status().isCreated()));
    approve(admin, challenge, adminDevice)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.self_approval").value(true));
    assertThat(
            count(
                "select count(*) from mlaa.approval where self and action_id = 'P-BASELINE-CHANGE'"))
        .isEqualTo(1);
  }

  @Test
  void 승인은_승인_행위가_있는_계정만_한다() throws Exception {
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    String memberAccount =
        flows.body(mvc.perform(get("/api/v1/me").cookie(member))).path("id").asString();

    // 프로젝트를 볼 수 없으면 없는 것으로
    open(member, 1).andExpect(status().isNotFound());

    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(
                    """
                    {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
                    """
                        .formatted(memberAccount, Seeds.PROJECT_MEMBER_ROLE, project),
                    owner),
                owner))
        .andExpect(status().isCreated());
    // 볼 수는 있어도 승인 행위가 없으면 승인하지 못한다
    open(member, 1).andExpect(status().isForbidden());
    // 승인 기록은 그 프로젝트의 감사 보기(편집자 역할에 있음)로도 읽는다
    mvc.perform(get("/api/v1/approvals").param("target_id", record).cookie(member))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(0));

    assertThat(
            count("select count(*) from mlaa.approval_challenge where target_kind = '기록(종류 무관)'"))
        .isZero();
  }
}
