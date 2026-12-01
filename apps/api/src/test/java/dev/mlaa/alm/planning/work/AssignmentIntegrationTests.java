package dev.mlaa.alm.planning.work;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 담당 — 정하기 · 바꾸기 · 풀기, 물려받음, 충돌, 권한(담당 행위 없으면 거부), 기록 버전은 그대로. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class AssignmentIntegrationTests {

  private static final UUID ASSIGNER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000c1");
  private static final String PATH = "/api/v1/records/{record_id}/assignment";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie assigner;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    // 조직 관리자 역할에 담당 행위를 더한 역할 — 담당 행위가 없는 역할과 견준다
    Seeds.run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%1$s', null, '일반', 1);
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%1$s', 1, null, '담당 지정자', now(), '없음');
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        select '%1$s', 1, a, null, '조직', '일반', '일반'
        from unnest(string_to_array('P-VIEW-META,P-VIEW-CONTENT,P-REQ,P-ASSIGN', ',')) as a;
        """
            .formatted(ASSIGNER_ROLE));
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    assigner = flows.workSession(owner, "assigner@example.test", ASSIGNER_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"담당 시험\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private String member(String email) throws Exception {
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = '" + email + "'")) {
      assertThat(row.next()).isTrue();
      return row.getString(1);
    }
  }

  /** 정한 요청 ID로 담당 쓰기 */
  private ResultActions putWithKey(String record, String body, String key) throws Exception {
    return mvc.perform(
        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
                "/api/v1/records/" + record + "/assignment")
            .with(
                org.springframework.security.test.web.servlet.request
                    .SecurityMockMvcRequestPostProcessors.csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body)
            .cookie(assigner));
  }

  private String requirement(String area) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"로그인","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1}}
                        """
                            .formatted(area),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private ResultActions assign(
      String record, @org.jspecify.annotations.Nullable String member, String seen, Cookie who)
      throws Exception {
    return mvc.perform(
        flows.put(
            "/api/v1/records/" + record + "/assignment",
            "{\"member_id\":%s,\"current_assignment_id\":%s}"
                .formatted(member == null ? "null" : "\"" + member + "\"", seen),
            who));
  }

  private static String quoted(String id) {
    return "\"" + id + "\"";
  }

  @Test
  void 정하고_바꾸고_풀며_요구는_영역의_담당을_물려받는다() throws Exception {
    String area = flows.functionArea(admin, project);
    String requirement = requirement(area);
    String m1 = member("admin@example.test");
    String m2 = member("assigner@example.test");

    // 아무도 없으면 두 칸 모두 빔
    mvc.perform(get("/api/v1/records/" + requirement + "/assignment").cookie(assigner))
        .andExpect(status().isOk())
        .andExpect(responseSchema("get", PATH, 200))
        .andExpect(jsonPath("$.direct_assignment").doesNotExist())
        .andExpect(jsonPath("$.shown_assignee").doesNotExist());

    // 영역에 담당 → 요구는 물려받음
    JsonNode areaAssigned =
        flows.body(
            assign(area, m1, "null", assigner)
                .andExpect(status().isOk())
                .andExpect(responseSchema("put", PATH, 200))
                .andExpect(jsonPath("$.direct_assignment.member_id").value(m1))
                .andExpect(jsonPath("$.shown_assignee.inherited").value(false)));
    assertThat(areaAssigned.path("direct_assignment").path("target_id").asString()).isEqualTo(area);
    mvc.perform(get("/api/v1/records/" + requirement + "/assignment").cookie(assigner))
        .andExpect(jsonPath("$.direct_assignment").doesNotExist())
        .andExpect(jsonPath("$.shown_assignee.member_id").value(m1))
        .andExpect(jsonPath("$.shown_assignee.source_record_id").value(area))
        .andExpect(jsonPath("$.shown_assignee.inherited").value(true));

    // 요구에 직접 담당 → 물려받지 않음
    String first =
        flows
            .body(
                assign(requirement, m2, "null", assigner)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.shown_assignee.member_id").value(m2))
                    .andExpect(jsonPath("$.shown_assignee.inherited").value(false)))
            .path("direct_assignment")
            .path("id")
            .asString();

    // 본 담당이 지금과 다르면 409
    assign(requirement, m1, "null", assigner)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"));

    // 바꾸기 = 옛 줄에 끊은 시각 + 새 줄
    String second =
        flows
            .body(
                assign(requirement, m1, quoted(first), assigner)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.direct_assignment.member_id").value(m1)))
            .path("direct_assignment")
            .path("id")
            .asString();
    assertThat(second).isNotEqualTo(first);
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.assignment where target_id = '"
                    + requirement
                    + "' and ended_at is not null"))
        .isEqualTo(1);

    // 풀기 = 끊은 시각만 → 다시 영역의 담당을 물려받음
    assign(requirement, null, quoted(second), assigner)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.direct_assignment").doesNotExist())
        .andExpect(jsonPath("$.shown_assignee.inherited").value(true));
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.assignment where target_id = '"
                    + requirement
                    + "' and ended_at is null"))
        .isZero();

    // 기록 버전 · 조직 권한 판은 그대로
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.record_version where rec_id = '" + requirement + "'"))
        .isEqualTo(1);

    // 허용 감사(대상 = 기록)와 영역 목록의 직접 담당
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-ASSIGN'"
                    + " and decision = '허용' and target_id = '"
                    + requirement
                    + "'"))
        .isEqualTo(3);
    mvc.perform(
            get("/api/v1/projects/" + project + "/requirement-areas")
                .cookie(assigner)
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(responseSchema("get", "/api/v1/projects/{project_id}/requirement-areas", 200))
        .andExpect(jsonPath("$.items[?(@.id == '" + area + "')].direct_assignee").value(m1));
  }

  @Test
  void 담당_행위가_없으면_거부되고_감사에_남는다() throws Exception {
    // 편집자에게는 담당 지정이 없다(프로젝트 관리자에게는 있다)
    Cookie editor = flows.workSession(owner, "editor@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, editor, Seeds.PROJECT_MEMBER_ROLE, project);
    String area = flows.functionArea(admin, project);
    assign(area, member("admin@example.test"), "null", editor)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.assignment")).isZero();
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-ASSIGN'"
                    + " and decision = '거부' and target_id = '"
                    + area
                    + "'"))
        .isEqualTo(1);
  }

  @Test
  void 구성원이_아니면_거부하고_연결이_없는_구성원은_재지정_필요로_보인다() throws Exception {
    String area = flows.functionArea(admin, project);
    assign(area, UUID.randomUUID().toString(), "null", assigner)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));

    // 작업 계정에 이어지지 않은 구성원 — 담당 줄은 남고 보이는 담당은 빔(담당 없음 — 재지정 필요)
    String loose =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/members",
                            "{\"name\":\"연결 없음\",\"email\":\"loose@example.test\"}",
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    assign(area, loose, "null", assigner)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.direct_assignment.member_id").value(loose))
        .andExpect(jsonPath("$.shown_assignee").doesNotExist());
    String requirement = requirement(area);
    mvc.perform(get("/api/v1/records/" + requirement + "/assignment").cookie(assigner))
        .andExpect(jsonPath("$.shown_assignee").doesNotExist());
  }

  @Test
  void 같은_요청을_다시_보내면_처음_결과를_주고_한_번만_적용한다() throws Exception {
    String area = flows.functionArea(admin, project);
    String body =
        "{\"member_id\":\"%s\",\"current_assignment_id\":null}"
            .formatted(member("admin@example.test"));
    String key = UUID.randomUUID().toString();
    String first =
        putWithKey(area, body, key)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String again =
        putWithKey(area, body, key)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(again).isEqualTo(first);
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.assignment")).isEqualTo(1);
  }

  @Test
  void 두_칸이_모두_있어야_한다() throws Exception {
    String area = flows.functionArea(admin, project);
    mvc.perform(
            flows.put(
                "/api/v1/records/" + area + "/assignment",
                "{\"member_id\":\"" + member("admin@example.test") + "\"}",
                assigner))
        .andExpect(status().is4xxClientError());
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.assignment")).isZero();
  }
}
