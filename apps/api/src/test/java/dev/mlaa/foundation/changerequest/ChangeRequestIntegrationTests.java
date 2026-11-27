package dev.mlaa.foundation.changerequest;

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
    return mvc.perform(
        flows.write(
            "/api/v1/approval-challenges",
            "{\"target_kind\":\"%s\",\"target_id\":\"%s\",\"target_version\":%d}"
                .formatted(kind, id, version),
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

  private void grantProjectRole(Cookie target, java.util.UUID role) throws Exception {
    String account =
        flows.body(mvc.perform(get("/api/v1/me").cookie(target))).path("id").asString();
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                """
                {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
                """
                    .formatted(account, role, project),
                owner))
        .andExpect(status().isCreated());
  }

  @Test
  void 승인된_요구는_변경_요청을_승인받아_반영할_때에만_새_버전이_된다() throws Exception {
    approval(admin, adminDevice, "요구", record, 1);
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
    // 제안자는 반영 권한이 없다
    apply(member, request, "00000000-0000-7000-8000-000000000001")
        .andExpect(status().isForbidden());

    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    apply(admin, request, approvalId).andExpect(status().isOk());

    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.title").value("다듬은 요구"))
        .andExpect(jsonPath("$.field_values['req.order']").value(7))
        .andExpect(jsonPath("$.field_values['req.class']").value("기능"))
        .andExpect(jsonPath("$.approved_version").value(2));
    mvc.perform(get("/api/v1/records/" + record + "/versions").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].ver").value(2))
        .andExpect(jsonPath("$.items[0].approved").value(true))
        .andExpect(jsonPath("$.items[0].proposal_id").value(request))
        .andExpect(jsonPath("$.items[1].approved").value(true));
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("반영됨"))
        .andExpect(jsonPath("$.apply_kind").value("승인본 변경"))
        .andExpect(jsonPath("$.approval_id").value(approvalId));
    mvc.perform(get("/api/v1/projects/" + project + "/change-requests").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(request));
    assertThat(count("select count(*) from mlaa.record_version where proposal_id is not null"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.approval_use")).isEqualTo(1);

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
  void 제안이_본_버전이_지금_버전과_다르면_받지도_반영하지도_않는다() throws Exception {
    String request =
        flows
            .body(propose(admin, 1, titleChange("제안한 제목")).andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                requirement("그 사이 고침").replace("{\"kind\":\"요구\",", "{\"base_version\":1,"),
                admin))
        .andExpect(status().isOk());

    // 낡은 버전을 본 제안은 올리지 못한다
    propose(admin, 1, titleChange("낡은 제안")).andExpect(status().isConflict());

    // 올린 뒤 대상이 바뀐 제안은 승인을 받아도 덮어쓰지 않는다 — 요청은 열린 채로 남는다
    String approvalId = approval(admin, adminDevice, "변경 요청", request, 0);
    apply(admin, request, approvalId).andExpect(status().isConflict());
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.title").value("그 사이 고침"));
    mvc.perform(get("/api/v1/change-requests/" + request).cookie(admin))
        .andExpect(jsonPath("$.status").value("열림"));
    assertThat(count("select count(*) from mlaa.approval_use")).isZero();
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
        .andExpect(jsonPath("$.reject_reason").value("범위 밖"));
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

  @Test
  void 볼_수_없는_사람과_소유자_계정은_변경_요청을_올리지_못한다() throws Exception {
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);

    propose(member, 1, titleChange("남의 프로젝트")).andExpect(status().isNotFound());
    propose(owner, 1, titleChange("소유자 계정")).andExpect(status().isForbidden());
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
}
