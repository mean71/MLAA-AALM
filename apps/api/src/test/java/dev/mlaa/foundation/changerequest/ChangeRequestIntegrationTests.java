package dev.mlaa.foundation.changerequest;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 변경 요청 — 올릴 때는 대상이 바뀌지 않고, 패스키를 다시 확인한 승인으로 반영할 때 새 버전이 생긴다. 낡은 제안은 덮어쓰지 않는다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ChangeRequestIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private static final tools.jackson.databind.json.JsonMapper JSON =
      tools.jackson.databind.json.JsonMapper.builder().build();

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private ClientPlatform adminDevice;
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
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"변경 프로젝트\"}", admin))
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

  private ResultActions challenge(Cookie session, String kind, String id, int version)
      throws Exception {
    // 변경 요청의 승인 화면은 화면처럼 승인 전 영향 미리보기의 지문을 싣는다(읽을 수 없으면 꼴만 맞춘 값 — 그 앞 판정이 거부한다)
    String impact = "";
    if (kind.equals("변경 요청")) {
      var preview =
          mvc.perform(get("/api/v1/change-requests/" + id + "/impact-preview").cookie(session))
              .andReturn()
              .getResponse();
      String fingerprint =
          preview.getStatus() == 200
              ? JSON.readTree(preview.getContentAsString()).path("fingerprint").asString()
              : "0".repeat(64);
      impact = ",\"impact_fingerprint\":\"" + fingerprint + "\"";
    }
    return mvc.perform(
        flows.write(
            "/api/v1/approval-challenges",
            "{\"target_kind\":\"%s\",\"target_id\":\"%s\",\"target_version\":%d%s}"
                .formatted(kind, id, version, impact),
            session));
  }

  /** 승인 화면을 열고 패스키를 다시 확인해 승인 ID를 받는다 */
  private String approval(Cookie session, ClientPlatform device, String kind, String id, int ver)
      throws Exception {
    JsonNode opened = flows.body(challenge(session, kind, id, ver).andExpect(status().isCreated()));
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approvals",
                        "{\"challenge_id\":\"%s\",\"credential\":%s}"
                            .formatted(
                                opened.path("id").asString(),
                                flows.assertion(device, opened.path("public_key"))),
                        session))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private ResultActions propose(Cookie session, int seenVersion, String changes) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/change-requests",
            """
            {"reason":"문구를 다듬는다","targets":[{"target_id":"%s","seen_ver":%d,"changes":[%s]}]}
            """
                .formatted(record, seenVersion, changes),
            session));
  }

  private static String titleChange(String title) {
    return "{\"path\":{\"field\":\"title\"},\"new_value\":\"%s\"}".formatted(title);
  }

  private ResultActions apply(Cookie session, String changeRequest, String approvalId)
      throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/change-requests/" + changeRequest + "/apply",
            "{\"approval_id\":\"%s\"}".formatted(approvalId),
            session));
  }

  private String grantProjectRole(Cookie target, java.util.UUID role) throws Exception {
    String account =
        flows.body(mvc.perform(get("/api/v1/me").cookie(target))).path("id").asString();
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

  @Test
  void 제안_후_쓰기_권한을_잃으면_반영과_승인_소비를_모두_거부한다() throws Exception {
    proposerLostAuthority("회수");
  }

  @Test
  void 제안_후_계정_연결이_해제되면_반영하지_못한다() throws Exception {
    proposerLostAuthority("연결 해제");
  }

  @Test
  void 제안_후_역할_정의에서_쓰기_권한이_빠지면_반영하지_못한다() throws Exception {
    proposerLostAuthority("역할 변경");
  }

  private void proposerLostAuthority(String change) throws Exception {
    Cookie proposer = flows.workSession(owner, "proposer@example.test", Seeds.MEMBER_ROLE);
    String grant = grantProjectRole(proposer, Seeds.PROJECT_MEMBER_ROLE);
    String account =
        flows.body(mvc.perform(get("/api/v1/me").cookie(proposer))).path("id").asString();
    String request =
        flows
            .body(propose(proposer, 1, titleChange("권한을 잃은 제안")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    if (change.equals("회수")) {
      mvc.perform(
              flows.write(
                  "/api/v1/org/role-grants/" + grant + "/revoke",
                  flows.revokeWithApproval(grant, project, owner),
                  owner))
          .andExpect(status().isOk());
    } else if (change.equals("연결 해제")) {
      Seeds.run(
          postgres,
          "update mlaa.account_link set unlinked_at = clock_timestamp() where acc_id = '"
              + account
              + "'");
    } else {
      Seeds.run(
          postgres,
          """
          insert into mlaa.access_role_version (role_id, ver, name, at, self_widen)
            values ('%1$s', 2, '쓰기 권한 없는 역할', now(), '없음');
          insert into mlaa.role_allowed_action (role_id, ver, action_id, scope, role_class, act_class)
            values ('%1$s', 2, 'P-VIEW-CONTENT', '프로젝트', '일반', '일반');
          update mlaa.access_role set cur_ver = 2 where id = '%1$s';
          """
              .formatted(Seeds.PROJECT_MEMBER_ROLE));
    }
    apply(admin, request, approvalId)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(1));
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("열림"));
    assertThat(
            count("select count(*) from mlaa.approval_use where action_id = 'P-BASELINE-CHANGE'"))
        .isZero();
    assertThat(count("select count(*) from mlaa.record_version where proposal_id is not null"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-BASELINE-CHANGE' and decision = '거부'"
                    + " and reason = '행위_권한_없음'"))
        .isEqualTo(1);
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void 승인본과_초안이_섞이면_반영을_거부하고_대상과_승인을_그대로_둔다(boolean draftFirst) throws Exception {
    approval(admin, adminDevice, "요구", record, 1);
    String draft =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            requirement("초안 요구"),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String request =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/change-requests",
                            """
                            {"targets":[{"target_id":"%s","seen_ver":1,"changes":[%s]},
                              {"target_id":"%s","seen_ver":1,"changes":[%s]}]}
                            """
                                .formatted(
                                    draftFirst ? draft : record,
                                    titleChange("첫 대상 수정"),
                                    draftFirst ? record : draft,
                                    titleChange("둘째 대상 수정")),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    String allowedAudits =
        "select count(*) from mlaa.audit_log where target_id = '"
            + request
            + "' and action_id = 'P-BASELINE-CHANGE' and decision = '허용'";
    long allowedBeforeApply = count(allowedAudits);
    apply(admin, request, approvalId)
        .andExpect(status().isUnprocessableContent())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(422))
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.title").isString())
        .andExpect(jsonPath("$.detail").value("승인본이 있는 대상과 초안 대상이 섞인 변경 요청은 지금 반영할 수 없습니다"));
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.title").value("첫 요구"))
        .andExpect(jsonPath("$.approved_version").value(1));
    mvc.perform(get("/api/v1/records/" + draft).cookie(admin))
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.title").value("초안 요구"))
        .andExpect(jsonPath("$.approved_version").doesNotExist());
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("열림"))
        .andExpect(jsonPath("$.approval_id").doesNotExist());
    assertThat(count("select count(*) from mlaa.record_version where proposal_id is not null"))
        .isZero();
    assertThat(count("select count(*) from mlaa.approval where id = '" + approvalId + "'"))
        .isEqualTo(1);
    assertThat(
            count("select count(*) from mlaa.approval_use where action_id = 'P-BASELINE-CHANGE'"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-BASELINE-CHANGE'"
                    + " and decision = '거부' and reason is null"))
        .isEqualTo(1);
    assertThat(count(allowedAudits)).isEqualTo(allowedBeforeApply);
  }

  @Test
  void 승인된_요구는_변경_요청을_승인받아_반영할_때에만_새_버전이_된다() throws Exception {
    approval(admin, adminDevice, "요구", record, 1);
    // 이 요구의 첫 판을 가리키는 다른 요구 — 반영으로 승인본이 된 새 판이 재확인 대상을 연다
    String referrer =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            requirement("가리키는 요구"),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                    .formatted(referrer, record),
                admin))
        .andExpect(status().isCreated());
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    grantProjectRole(member, Seeds.PROJECT_MEMBER_ROLE);

    String request =
        flows
            .body(
                propose(
                        member,
                        1,
                        titleChange("다듬은 요구")
                            + ",{\"path\":{\"field\":\"req.order\"},\"new_value\":7}")
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    // 올리기만 해서는 대상이 바뀌지 않는다
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.title").value("첫 요구"));
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(member))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("열림"))
        .andExpect(jsonPath("$.reason").value("문구를 다듬는다"))
        .andExpect(jsonPath("$.targets[0].seen_ver").value(1))
        .andExpect(jsonPath("$.targets[0].changes.length()").value(2));
    checkReadSchemas(request);
    // 제안자는 반영 권한이 없다
    apply(member, request, "00000000-0000-7000-8000-000000000001")
        .andExpect(status().isForbidden());

    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    apply(admin, request, approvalId).andExpect(status().isOk());
    checkReadSchemas(request);

    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.title").value("다듬은 요구"))
        .andExpect(jsonPath("$.field_values['req.order']").value(7))
        .andExpect(jsonPath("$.field_values['req.class']").value("기능"))
        .andExpect(jsonPath("$.approved_version").value(2));
    mvc.perform(get("/api/v1/records/" + record + "/versions").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/records/{record_id}/versions"))
        .andExpect(jsonPath("$.items[0].ver").value(2))
        .andExpect(jsonPath("$.items[0].approved").value(true))
        .andExpect(jsonPath("$.items[0].proposal_id").value(request))
        .andExpect(jsonPath("$.items[1].approved").value(true));
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("반영됨"))
        .andExpect(jsonPath("$.approval_id").value(approvalId));
    mvc.perform(get("/api/v1/projects/" + project + "/change-requests").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].apply_kind").value("승인본 변경"))
        .andExpect(jsonPath("$.items[0].id").value(request));
    assertThat(count("select count(*) from mlaa.record_version where proposal_id is not null"))
        .isEqualTo(1);
    assertThat(
            count("select count(*) from mlaa.approval_use where action_id = 'P-BASELINE-CHANGE'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.recheck_target where cause_rec_id = '"
                    + record
                    + "' and cause_ver = 2 and target_id = '"
                    + referrer
                    + "'"))
        .isEqualTo(1);

    // 승인 하나는 한 번의 반영에만 쓰인다 — 닫힌 요청에도, 다른 요청에도 다시 쓰지 못한다
    apply(admin, request, approvalId).andExpect(status().isUnprocessableContent());
    String second =
        flows
            .body(propose(member, 2, titleChange("또 다듬음")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    apply(admin, second, approvalId).andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(2));
  }

  @Test
  void 변경_요청_반영은_칸_속성을_걸지_않고_제안한_칸만_바꾼다() throws Exception {
    // 분야 · 드라이버가 없는 옛 판 — 반영해도 기본값이 들어가지 않는다
    Seeds.run(
        postgres,
        "set session_replication_role = replica; update mlaa.record_version set field_values ="
            + " field_values - 'rqa.area' - 'req.driver' where rec_id = '"
            + record
            + "'; set session_replication_role = origin;");
    approval(admin, adminDevice, "요구", record, 1);
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    grantProjectRole(member, Seeds.PROJECT_MEMBER_ROLE);
    String request =
        flows
            .body(propose(member, 1, titleChange("다듬은 요구")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    apply(admin, request, approval(admin, adminDevice, "변경 요청", request, 0))
        .andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.record_version where rec_id = '"
                    + record
                    + "' and ver = 2 and title = '다듬은 요구'"
                    + " and not jsonb_exists(field_values, 'rqa.area')"
                    + " and not jsonb_exists(field_values, 'req.driver')"))
        .isEqualTo(1);
  }

  @Test
  void 변경_요청으로_기능_영역을_승인_상태로_반영해도_번호와_승인_값을_거부하지_않는다() throws Exception {
    // 칸 속성(서버가 채우는 번호 · 승인 전용 값)은 변경 요청 반영에 걸지 않는다 — 승인이 이미 판단했다
    approval(admin, adminDevice, "기록(종류 무관)", area, 1);
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    grantProjectRole(member, Seeds.PROJECT_MEMBER_ROLE);
    String request =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/change-requests",
                            """
                            {"reason":"영역을 승인 상태로","targets":[{"target_id":"%s","seen_ver":1,
                             "changes":[{"path":{"field":"rg.status"},"new_value":"승인"}]}]}
                            """
                                .formatted(area),
                            member))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    apply(admin, request, approval(admin, adminDevice, "변경 요청", request, 0))
        .andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.record_version v join mlaa.record r on r.id = v.rec_id"
                    + " where v.rec_id = '"
                    + area
                    + "' and v.ver = 2 and v.field_values ->> 'rg.status' = '승인'"
                    + " and v.field_values ->> 'rg.no' = r.no"))
        .isEqualTo(1);
  }

  @Test
  void 제안이_본_버전이_지금_버전과_다르면_받지도_반영하지도_않는다() throws Exception {
    String request =
        flows
            .body(propose(admin, 1, titleChange("제안한 제목")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                requirement("그 사이 고침")
                    .replace("{\"kind\":\"요구\",", "{\"base_version\":1,")
                    .replace("\"field_values\":{", "\"field_values\":{\"req.driver\":false,"),
                admin))
        .andExpect(status().isOk());

    // 낡은 버전을 본 제안은 올리지 못한다
    propose(admin, 1, titleChange("낡은 제안")).andExpect(status().isConflict());

    // 올린 뒤 대상이 바뀐 제안은 승인을 받아도 덮어쓰지 않는다 — 요청은 닫히지 않고 낡음으로 보인다
    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    apply(admin, request, approvalId).andExpect(status().isConflict());
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.title").value("그 사이 고침"));
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("낡음"));
    assertThat(
            count("select count(*) from mlaa.approval_use where action_id = 'P-BASELINE-CHANGE'"))
        .isZero();

    // 목록에서 낡음으로 거르고, 열림에는 들지 않는다
    String list = "/api/v1/projects/" + project + "/change-requests";
    mvc.perform(get(list).param("status", "낡음").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(request))
        .andExpect(jsonPath("$.items[0].status").value("낡음"));
    mvc.perform(get(list).param("status", "열림").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    // 낡은 요청도 반려해 닫을 수 있다
    mvc.perform(flows.write("/api/v1/change-requests/" + request + "/reject", "{}", admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("반려됨"));
  }

  @Test
  void 반려한_변경_요청은_승인도_반영도_되지_않는다() throws Exception {
    String request =
        flows
            .body(propose(admin, 1, titleChange("반려될 제안")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);

    mvc.perform(
            flows.write(
                "/api/v1/change-requests/" + request + "/reject",
                "{\"reject_reason\":\"범위 밖\"}",
                admin))
        .andExpect(status().isOk());

    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("반려됨"))
        .andExpect(jsonPath("$.reject_reason").value("범위 밖"))
        .andExpect(jsonPath("$.rejected_at").isString());
    checkReadSchemas(request);
    mvc.perform(get("/api/v1/projects/" + project + "/change-requests").cookie(admin))
        .andExpect(jsonPath("$.items[0].reject_reason").value("범위 밖"));
    apply(admin, request, approvalId).andExpect(status().isUnprocessableContent());
    challenge(admin, "변경 요청", request, 0).andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(1));
  }

  @Test
  void 받을_수_없는_값이나_없는_줄을_바꾸는_제안은_올릴_때_거른다() throws Exception {
    propose(admin, 1, "{\"path\":{\"field\":\"req.class\"},\"new_value\":\"없는 값\"}")
        .andExpect(status().isUnprocessableContent());
    propose(
            admin,
            1,
            "{\"path\":{\"field\":\"text\",\"array\":\"aci_lines\",\"line_id\":99},\"new_value\":\"x\"}")
        .andExpect(status().isUnprocessableContent());
    propose(admin, 1, titleChange("하나") + "," + titleChange("둘"))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.change_request")).isZero();
  }

  /** 수용 기준 줄 하나 — 본문 · 하위 번호만 바꿔 쓴다 */
  private static String line(String text, String lineNo) {
    return String.join(
        ",",
        "{\"aci.text\":\"" + text + "\"",
        "\"aci.line_no\":\"" + lineNo + "\"",
        "\"aci.line_kind\":\"수용 기준\"",
        "\"aci.release\":1",
        "\"aci.moscow\":\"필수\"",
        "\"aci.cleanup\":\"정리됨\"",
        "\"verify_methods\":[\"시험\"]}");
  }

  /** 수용 기준 두 줄을 가진 판 2를 만들고 승인한 뒤 줄 ID 둘을 돌려준다 */
  private int[] approvedWithTwoLines() throws Exception {
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                """
                {"base_version":1,"title":"첫 요구","field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1,"aci_lines":[%s,%s]}}
                """
                    .formatted(area, line("첫 줄", "1"), line("둘째 줄", "2")),
                admin))
        .andExpect(status().isOk());
    approval(admin, adminDevice, "요구", record, 2);
    JsonNode lines =
        flows
            .body(mvc.perform(get("/api/v1/records/" + record).cookie(admin)))
            .path("field_values")
            .path("aci_lines");
    return new int[] {lines.get(0).path("line_id").asInt(), lines.get(1).path("line_id").asInt()};
  }

  @Test
  void 변경_요청으로_딸린_줄을_더하고_빼고_고쳐_반영한다() throws Exception {
    int[] ids = approvedWithTwoLines();
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    grantProjectRole(member, Seeds.PROJECT_MEMBER_ROLE);
    String request =
        flows
            .body(
                propose(
                        member,
                        2,
                        """
                        {"path":{"array":"aci_lines","line_id":%d},"new_value":null},
                        {"path":{"array":"aci_lines","client_line_key":"n1"},"new_value":%s},
                        {"path":{"field":"aci.moscow","array":"aci_lines","line_id":%d},"new_value":"권장"}
                        """
                            .formatted(ids[0], line("새 줄", "3"), ids[1]))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 올리기만 해서는 대상이 바뀌지 않는다. 비교의 이전 값: 빼는 줄은 그 줄 전체, 새 줄은 없음
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.field_values.aci_lines.length()").value(2));
    JsonNode changes =
        flows
            .body(mvc.perform(get("/api/v1/change-requests/" + request).cookie(member)))
            .path("targets")
            .get(0)
            .path("changes");
    assertThat(changes.size()).isEqualTo(3);
    for (JsonNode change : changes) {
      JsonNode path = change.path("path");
      if (path.has("client_line_key")) {
        assertThat(path.path("client_line_key").asString()).isEqualTo("n1");
        assertThat(path.has("field")).isFalse();
        assertThat(change.path("old").isMissingNode() || change.path("old").isNull()).isTrue();
        assertThat(change.path("new_value").path("aci.text").asString()).isEqualTo("새 줄");
      } else if (!path.has("field")) {
        assertThat(path.path("line_id").asInt()).isEqualTo(ids[0]);
        assertThat(change.path("old").path("aci.text").asString()).isEqualTo("첫 줄");
        assertThat(change.path("new_value").isMissingNode() || change.path("new_value").isNull())
            .isTrue();
      } else {
        assertThat(change.path("old").asString()).isEqualTo("필수");
      }
    }
    // 줄 단위 경로 · 줄 묶음 값도 계약의 응답 꼴에 맞는다
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(responseSchema("/api/v1/change-requests/{change_request_id}"));
    mvc.perform(get("/api/v1/projects/" + project + "/change-requests").cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/change-requests"));

    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    apply(admin, request, approvalId).andExpect(status().isOk());
    JsonNode lines =
        flows
            .body(mvc.perform(get("/api/v1/records/" + record).cookie(admin)))
            .path("field_values")
            .path("aci_lines");
    assertThat(lines.size()).isEqualTo(2);
    assertThat(lines.get(0).path("line_id").asInt()).isEqualTo(ids[1]);
    assertThat(lines.get(0).path("aci.moscow").asString()).isEqualTo("권장");
    assertThat(lines.get(1).path("aci.text").asString()).isEqualTo("새 줄");
    // 새 줄은 기록 엔진이 다음 줄 ID를 매긴다 — 뺀 줄의 ID를 다시 쓰지 않는다
    assertThat(lines.get(1).path("line_id").asInt()).isGreaterThan(ids[1]);
    assertThat(lines.get(1).has("client_line_key")).isFalse();
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.approved_version").value(3));
  }

  @Test
  void 변경_요청으로_더한_줄의_번호는_반영할_때_매기고_뺀_줄의_번호를_다시_쓰지_않는다() throws Exception {
    int[] ids = approvedWithTwoLines();
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    grantProjectRole(member, Seeds.PROJECT_MEMBER_ROLE);
    // 끝 줄(번호 2)을 빼는 변경 요청을 반영한다
    String removal =
        flows
            .body(
                propose(
                        member,
                        2,
                        "{\"path\":{\"array\":\"aci_lines\",\"line_id\":%d},\"new_value\":null}"
                            .formatted(ids[1]))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    apply(admin, removal, approval(admin, adminDevice, "변경 요청", removal, 0))
        .andExpect(status().isOk());
    // 번호 없이 새 줄을 더하는 변경 요청 — 올릴 때는 번호가 없고 반영할 때 받는다
    String unnumbered = line("더한 줄", "").replace("\"aci.line_no\":\"\",", "");
    String addition =
        flows
            .body(
                propose(
                        member,
                        3,
                        """
                        {"path":{"array":"aci_lines","client_line_key":"n1"},"new_value":%s},
                        {"path":{"field":"verify_methods","array":"aci_lines","line_id":%d},"new_value":["시연","분석"]}
                        """
                            .formatted(unnumbered, ids[0]))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    apply(admin, addition, approval(admin, adminDevice, "변경 요청", addition, 0))
        .andExpect(status().isOk());
    JsonNode lines =
        flows
            .body(mvc.perform(get("/api/v1/records/" + record).cookie(admin)))
            .path("field_values")
            .path("aci_lines");
    assertThat(lines.size()).isEqualTo(2);
    int addedAt = lines.get(0).path("aci.text").asString().equals("더한 줄") ? 0 : 1;
    JsonNode added = lines.get(addedAt);
    assertThat(added.path("aci.text").asString()).isEqualTo("더한 줄");
    // 뺀 줄의 번호 2가 아니라 3, 줄 ID도 뺀 줄의 것과 다르다(뺀 줄을 가리키던 참조가 새 줄로 옮겨 가지 않는다)
    assertThat(added.path("aci.line_no").asString()).isEqualTo("3");
    assertThat(added.path("line_id").asInt()).isGreaterThan(ids[1]);
    // 남은 줄의 검증 방법도 같은 길(줄의 칸 고치기)로 바뀐다
    JsonNode kept = lines.get(1 - addedAt);
    assertThat(kept.path("line_id").asInt()).isEqualTo(ids[0]);
    assertThat(kept.path("verify_methods").size()).isEqualTo(2);
  }

  @Test
  void 빼는_줄의_칸을_함께_고치거나_경로가_맞지_않는_줄_제안은_거른다() throws Exception {
    int[] ids = approvedWithTwoLines();
    // 빼는 줄의 칸을 함께 고침
    propose(
            admin,
            2,
            """
            {"path":{"array":"aci_lines","line_id":%d},"new_value":null},
            {"path":{"field":"aci.moscow","array":"aci_lines","line_id":%d},"new_value":"권장"}
            """
                .formatted(ids[0], ids[0]))
        .andExpect(status().isUnprocessableContent());
    // 새 줄에 칸 이름을 붙임 · 줄 ID와 임시 열쇠를 함께 씀
    propose(
            admin,
            2,
            "{\"path\":{\"field\":\"aci.text\",\"array\":\"aci_lines\",\"client_line_key\":\"n1\"},\"new_value\":\"x\"}")
        .andExpect(status().isUnprocessableContent());
    propose(
            admin,
            2,
            "{\"path\":{\"array\":\"aci_lines\",\"line_id\":%d,\"client_line_key\":\"n1\"},\"new_value\":null}"
                .formatted(ids[0]))
        .andExpect(status().isUnprocessableContent());
    // 새 줄의 값이 줄 묶음이 아님 · 없는 줄 빼기 · 새 줄이 종류 정의에 맞지 않음(필수 칸 빠짐)
    propose(
            admin,
            2,
            "{\"path\":{\"array\":\"aci_lines\",\"client_line_key\":\"n1\"},\"new_value\":\"글\"}")
        .andExpect(status().isUnprocessableContent());
    propose(admin, 2, "{\"path\":{\"array\":\"aci_lines\",\"line_id\":999},\"new_value\":null}")
        .andExpect(status().isUnprocessableContent());
    propose(
            admin,
            2,
            "{\"path\":{\"array\":\"aci_lines\",\"client_line_key\":\"n1\"},\"new_value\":{\"aci.text\":\"번호 없는 줄\"}}")
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.change_request")).isZero();
  }

  @Test
  void 볼_수_없는_사람은_변경_요청을_올리지_못한다() throws Exception {
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);

    propose(member, 1, titleChange("남의 프로젝트")).andExpect(status().isNotFound());
    String request =
        flows
            .body(propose(admin, 1, titleChange("보이지 않는 제안")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(member))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/" + project + "/change-requests").cookie(member))
        .andExpect(status().isNotFound());
    assertThat(count("select count(*) from mlaa.change_request")).isEqualTo(1);
  }

  /** 긴 글 하나 — 따옴표 · 역슬래시 · 줄바꿈 · 보조 평면 글자를 앞에 두고 길이(UTF-16 단위)를 맞춘다 */
  private static String longText(int length) {
    String head = "\"따옴표\" 역슬래시\\ 줄바꿈\n탭\t 😀𠀀 ";
    return head + "가".repeat(length - head.length());
  }

  private static String change(String field, @org.jspecify.annotations.Nullable String value) {
    return "{\"path\":{\"field\":\"%s\"},\"new_value\":%s}"
        .formatted(field, JSON.writeValueAsString(value));
  }

  @Test
  void 긴_글의_변경_요청은_칸의_상한까지_받고_원문_그대로_반영한다() throws Exception {
    // 칸의 상한(요구의 해결 방안 20000자)을 넘으면 자르지 않고 거부한다 — 직렬화한 길이로 막지 않는다
    propose(admin, 1, change("req.solution", longText(20001)))
        .andExpect(status().isUnprocessableContent());
    for (int length : new int[] {4000, 4001}) {
      propose(admin, 1, change("req.solution", longText(length))).andExpect(status().isCreated());
    }
    String text = longText(20000);
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                ("{\"base_version\":1,\"field_values\":{\"req.driver\":false,\"req.class\":\"기능\",\"req.status\":\"후보\","
                        + "\"req.group\":\"%s\",\"req.order\":1,\"req.memo\":\"지울 메모\"}}")
                    .formatted(area),
                admin))
        .andExpect(status().isOk());
    String request =
        flows
            .body(
                propose(admin, 2, change("req.solution", text) + "," + change("req.memo", null))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    assertThat(
            count(
                "select count(*) from mlaa.change_request_field where cp_id = '"
                    + request
                    + "' and field = 'req.solution' and char_length(new_value) > 4000"))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(
            jsonPath("$.targets[0].changes[?(@.path.field == 'req.solution')].new_value")
                .value(text))
        .andExpect(
            jsonPath("$.targets[0].changes[?(@.path.field == 'req.memo')].old").value("지울 메모"));

    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    apply(admin, request, approvalId).andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.field_values['req.solution']").value(text))
        .andExpect(jsonPath("$.field_values['req.memo']").doesNotExist());
  }

  @Test
  void 변경_요청의_대상은_50건까지_받고_51건이면_형식_오류로_거른다() throws Exception {
    List<String> targets = new ArrayList<>();
    for (int i = 0; i < 51; i++) {
      String target =
          i == 0
              ? record
              : flows
                  .body(
                      mvc.perform(
                              flows.write(
                                  "/api/v1/projects/" + project + "/records",
                                  requirement("대상 " + i),
                                  admin))
                          .andExpect(status().isCreated()))
                  .path("id")
                  .asString();
      targets.add(
          "{\"target_id\":\"%s\",\"seen_ver\":1,\"changes\":[%s]}"
              .formatted(target, titleChange("고친 대상 " + i)));
    }
    String path = "/api/v1/projects/" + project + "/change-requests";

    mvc.perform(
            flows.write(
                path,
                "{\"reason\":\"한꺼번에\",\"targets\":[" + String.join(",", targets) + "]}",
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.errors[0].field").value("/targets"));
    assertThat(count("select count(*) from mlaa.change_request")).isZero();

    // 경계 — 50건은 상한에 걸리지 않고 올라간다
    mvc.perform(
            flows.write(
                path,
                "{\"reason\":\"한꺼번에\",\"targets\":["
                    + String.join(",", targets.subList(0, 50))
                    + "]}",
                admin))
        .andExpect(status().isCreated());
    assertThat(count("select count(*) from mlaa.change_request")).isEqualTo(1);
  }

  private void checkReadSchemas(String request) throws Exception {
    JsonNode list =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/change-requests").cookie(admin))
                .andExpect(responseSchema("/api/v1/projects/{project_id}/change-requests"))
                .andExpect(jsonPath("$.items[0].id").value(request))
                .andExpect(jsonPath("$.items[0].at").isString())
                .andExpect(jsonPath("$.items[0].change_request_at").doesNotExist()));
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(responseSchema("/api/v1/change-requests/{change_request_id}"))
        .andExpect(jsonPath("$.id").value(request))
        .andExpect(jsonPath("$.at").value(list.path("items").get(0).path("at").asString()))
        .andExpect(
            jsonPath("$.change_request_at").value(list.path("items").get(0).path("at").asString()))
        .andExpect(jsonPath("$.targets[0].changes[?(@.path.field == 'title')].old").value("첫 요구"))
        .andExpect(
            jsonPath("$.targets[0].changes[?(@.path.field == 'title')].new_value").isNotEmpty());
  }

  private String proposeId(String title) throws Exception {
    return flows
        .body(propose(admin, 1, titleChange(title)).andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  @Test
  void 승인은_다른_변경_요청에_넘기거나_다시_쓰지_못하고_숨긴_프로젝트의_요청_감사는_보이지_않는다() throws Exception {
    String first = proposeId("첫 제안");
    String second = proposeId("둘째 제안");
    String forFirst = approval(admin, adminDevice, "변경 요청", first, 0);

    // 다른 대상으로 넘긴 승인은 효과 · 사용 없이 거부한다
    apply(admin, second, forFirst)
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    assertThat(count("select count(*) from mlaa.approval_use where apr_id = '" + forFirst + "'"))
        .isZero();
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(1));

    // 원래 대상에는 한 번 쓰인다
    apply(admin, first, forFirst).andExpect(status().isOk());
    assertThat(count("select count(*) from mlaa.approval_use where apr_id = '" + forFirst + "'"))
        .isEqualTo(1);
    // 쓴 승인을 다시 쓰지 못한다
    apply(admin, second, forFirst).andExpect(status().isUnprocessableEntity());
    assertThat(count("select count(*) from mlaa.approval_use where apr_id = '" + forFirst + "'"))
        .isEqualTo(1);

    // 감사: 허용과 거부 모두 인증된 사람 세션의 출처 · 근거 · 권한 판으로 남는다
    assertThat(
            count(
                "select count(*) from mlaa.audit_log a where a.target_id = '"
                    + second
                    + "' and a.action_id = 'P-BASELINE-CHANGE' and a.decision = '거부'"
                    + " and a.origin = '웹' and a.conn_id is null and a.basis = '주체=사람 세션'"
                    + " and a.src_ver = (select o.auth_ver from mlaa.organization o where o.id = a.org_id)"))
        .isEqualTo(2);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + first
                    + "' and action_id = 'P-BASELINE-CHANGE' and decision = '허용'"
                    + " and origin = '웹' and basis = '주체=사람 세션'"))
        // 승인 화면 열기 · 승인 · 반영 한 건씩
        .isEqualTo(3);

    // 이 프로젝트의 내용을 볼 수 없는 같은 조직 사람(조직 구성원 역할 — 감사 보기 없음)에게 요청 감사는 거부된다
    Cookie member = flows.workSession(owner, "reader@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/audit-logs").param("target_id", second).cookie(member))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/audit-logs").param("size", "100").cookie(member))
        .andExpect(status().isForbidden());
    // 올리기 허용 1 + 반영 거부 2
    mvc.perform(get("/api/v1/audit-logs").param("target_id", second).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(3));
  }

  private String proposeOn(String target, String reason, String title) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/change-requests",
                        """
                        {"reason":"%s","targets":[{"target_id":"%s","seen_ver":1,"changes":[%s]}]}
                        """
                            .formatted(reason, target, titleChange(title)),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  @Test
  void 변경_요청_목록은_상태_대상_찾기_정렬_쪽을_서버에서_처리한다() throws Exception {
    String other =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            requirement("둘째 요구"),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String first = proposeOn(record, "첫 제안의 이유", "가");
    String rejected = proposeOn(record, "반려할 제안", "나");
    String special = proposeOn(other, "특별한 까닭", "다");
    mvc.perform(
            flows.write(
                "/api/v1/change-requests/" + rejected + "/reject",
                "{\"reject_reason\":\"범위 밖\"}",
                admin))
        .andExpect(status().isOk());
    String list = "/api/v1/projects/" + project + "/change-requests";

    // 상태 — 서버가 계산하는 값으로 거른다
    mvc.perform(get(list).param("status", "열림").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/projects/{project_id}/change-requests"))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[?(@.id == '" + rejected + "')]").isEmpty());
    mvc.perform(get(list).param("status", "반려됨").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(rejected));
    mvc.perform(get(list).param("status", "승인").cookie(admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.code").doesNotExist());

    // 대상 기록 · 대상 종류
    mvc.perform(get(list).param("target_id", other).cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(special));
    mvc.perform(get(list).param("kind", "요구").cookie(admin))
        .andExpect(jsonPath("$.total").value(3));
    mvc.perform(get(list).param("kind", "결정").cookie(admin))
        .andExpect(jsonPath("$.total").value(0))
        .andExpect(jsonPath("$.items").isEmpty());

    // 찾기 글자 — 이유 · 반려 사유
    mvc.perform(get(list).param("q", "특별").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(special));
    mvc.perform(get(list).param("q", "범위 밖").cookie(admin))
        .andExpect(jsonPath("$.items[0].id").value(rejected));

    // 정렬과 쪽 — 쪽을 넘겨도 전체 수는 같다
    mvc.perform(get(list).param("sort", "at").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.items[0].id").value(first))
        .andExpect(jsonPath("$.items[2].id").value(special))
        .andExpect(jsonPath("$.page").value(1))
        .andExpect(jsonPath("$.size").value(25));
    mvc.perform(get(list).cookie(admin)).andExpect(jsonPath("$.items[0].id").value(special));
    mvc.perform(get(list).param("page", "2").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.page").value(2))
        .andExpect(jsonPath("$.items").isEmpty());

    // 올린 사람 · 반영 종류로 거른다 — 전체 수와 쪽도 같은 조건으로 센다
    String proposer =
        flows
            .body(mvc.perform(get(list).param("target_id", other).cookie(admin)))
            .path("items")
            .get(0)
            .path("acc_id")
            .asString();
    mvc.perform(
            get(list).param("filter", "acc_id:eq:" + proposer).param("size", "25").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/projects/{project_id}/change-requests"))
        .andExpect(jsonPath("$.total").value(3));
    mvc.perform(
            get(list)
                .param("filter", "acc_id:eq:" + proposer)
                .param("page", "2")
                .param("size", "25")
                .cookie(admin))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get(list).param("filter", "acc_id:eq:" + UUID.randomUUID()).cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get(list).param("filter", "apply_kind:eq:승인본 변경").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    // 묶기는 묶을 열을 앞에 둔 정렬로 — 같은 묶음의 줄이 붙어 온다
    var grouped =
        flows.body(mvc.perform(get(list).param("sort", "status,-at").cookie(admin))).path("items");
    var order =
        java.util.stream.IntStream.range(0, grouped.size())
            .mapToObj(i -> grouped.get(i).path("id").asString())
            .toList();
    // 묶음끼리의 차례는 DB 정렬 규칙을 따른다 — 열림 둘이 붙어 있고 그 안은 최신 순이면 된다
    assertThat(order).containsExactlyInAnyOrder(first, rejected, special);
    assertThat(order.indexOf(first) - order.indexOf(special)).isEqualTo(1);
    mvc.perform(get(list).param("sort", "acc_id,apply_kind,-at").cookie(admin))
        .andExpect(status().isOk());
    mvc.perform(get(list).param("filter", "acc_id:eq:사람").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(list).param("filter", "apply_kind:eq:없는 종류").cookie(admin))
        .andExpect(status().isUnprocessableContent());

    // 받지 않는 조건은 조용히 무시하지 않는다
    mvc.perform(get(list).param("sort", "reason").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(list).param("filter", "status:eq:열림").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(list).param("group", "status").cookie(admin))
        .andExpect(status().isUnprocessableContent());

    // 다른 조직에는 프로젝트가 없는 것으로 보인다
    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");
    Cookie strangerWork = flows.workSession(stranger, "worker@example.test", Seeds.ORG_ADMIN_ROLE);
    mvc.perform(get(list).param("status", "열림").cookie(strangerWork))
        .andExpect(status().isNotFound());
    mvc.perform(get(list).param("filter", "acc_id:eq:" + proposer).cookie(strangerWork))
        .andExpect(status().isNotFound());
  }

  @Test
  void 빈_사유의_반려는_사유_없이_남고_감사는_판정으로_좁힌다() throws Exception {
    String request = proposeId("반려할 제안");
    mvc.perform(
            flows.write(
                "/api/v1/change-requests/" + request + "/reject",
                "{\"reject_reason\":\"   \"}",
                admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("반려됨"))
        .andExpect(jsonPath("$.rejected_at").isString())
        .andExpect(jsonPath("$.reject_reason").doesNotExist());
    // 버전 충돌 하나를 남긴다
    mvc.perform(
            flows.put("/api/v1/records/" + record, "{\"base_version\":9,\"title\":\"충돌\"}", admin))
        .andExpect(status().isConflict());

    for (String decision : new String[] {"허용", "버전 불일치"}) {
      long expected =
          count(
              "select count(*) from mlaa.audit_log where decision = '"
                  + decision
                  + "' and target_id = '"
                  + record
                  + "'");
      assertThat(expected).isPositive();
      mvc.perform(
              get("/api/v1/audit-logs")
                  .param("target_id", record)
                  .param("decision", decision)
                  .param("size", "100")
                  .cookie(admin))
          .andExpect(status().isOk())
          .andExpect(responseSchema("/api/v1/audit-logs"))
          .andExpect(jsonPath("$.total").value((int) expected))
          .andExpect(jsonPath("$.items[?(@.decision != '" + decision + "')]").isEmpty());
    }
    mvc.perform(get("/api/v1/audit-logs").param("decision", "보류").cookie(admin))
        .andExpect(status().isUnprocessableContent());
  }
}
