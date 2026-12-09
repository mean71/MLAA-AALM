package dev.mlaa.foundation.records;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 휴지통과 보관한 프로젝트 — 승인된 적 없는 기록은 버전 없이 휴지통으로 가고 복원되며, 보관한 프로젝트는 모든 쓰기 길에서 거부된다(거부도 감사에 남는다). */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class TrashAndArchiveIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie viewer;
  private com.webauthn4j.test.client.ClientPlatform adminDevice;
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
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"보관 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, viewer, Seeds.VIEWER_ROLE, project);
    area = flows.functionArea(admin, project);
    record = create("지울 요구");
  }

  private String create(String title) throws Exception {
    return flows.body(createCall(title).andExpect(status().isCreated())).path("id").asString();
  }

  private ResultActions createCall(String title) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            """
            {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
             "req.group":"%s","req.order":1}}
            """
                .formatted(title, area),
            admin));
  }

  private ResultActions delete(String id, int base, Cookie session) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/records/" + id + "/delete", "{\"base_version\":%d}".formatted(base), session));
  }

  private ResultActions restore(String id, int base) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/records/" + id + "/restore", "{\"base_version\":%d}".formatted(base), admin));
  }

  private ResultActions settings(String body, Cookie session) throws Exception {
    return mvc.perform(
        patch("/api/v1/projects/" + project)
            .with(csrf())
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body)
            .cookie(session));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  @Test
  void 승인된_적_없는_요구는_버전_없이_휴지통으로_가고_복원된다() throws Exception {
    delete(record, 1, admin)
        .andExpect(status().isOk())
        .andExpect(responseSchema("post", "/api/v1/records/{record_id}/delete", 200))
        .andExpect(jsonPath("$.id").value(record))
        .andExpect(jsonPath("$.version").value(1));
    assertThat(count("select count(*) from mlaa.record_version where rec_id = '" + record + "'"))
        .isEqualTo(1);

    // 목록 · 요구 목록에서 빠지고 휴지통 조건에서만 보인다
    mvc.perform(get("/api/v1/projects/" + project + "/requirements").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(
            get("/api/v1/projects/" + project + "/records")
                .param("kind", "요구")
                .param("trash", "true")
                .cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(record))
        .andExpect(jsonPath("$.items[0].trashed_at").isString())
        .andExpect(jsonPath("$.items[0].trashed_by_id").isString());

    // 휴지통의 기록은 고치지 못하고, 두 번 옮기지 못한다
    mvc.perform(
            flows.put("/api/v1/records/" + record, "{\"base_version\":1,\"title\":\"고침\"}", admin))
        .andExpect(status().isUnprocessableContent());
    delete(record, 1, admin).andExpect(status().isUnprocessableContent());

    // 옮기기 · 꺼냄이 감사에 따로 남는다(버전은 생기지 않음)
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + record
                    + "' and decision = '허용' and to_ver is null and basis like '%처리=휴지통으로'"))
        .isEqualTo(1);

    restore(record, 1)
        .andExpect(status().isOk())
        .andExpect(responseSchema("post", "/api/v1/records/{record_id}/restore", 200))
        .andExpect(jsonPath("$.version").value(1));
    mvc.perform(get("/api/v1/projects/" + project + "/requirements").cookie(admin))
        .andExpect(jsonPath("$.total").value(1));
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + record
                    + "' and basis like '%처리=휴지통에서 꺼냄'"))
        .isEqualTo(1);

    // 휴지통에도 없고 범위에서 뺀 것도 아니면 복원할 것이 없다
    restore(record, 1).andExpect(status().isUnprocessableContent());
  }

  @Test
  void 본_버전이_다르거나_권한이_없으면_옮기지_않는다() throws Exception {
    delete(record, 2, admin).andExpect(status().isConflict());
    delete(record, 1, viewer).andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.record where trashed_at is not null")).isZero();
  }

  @Test
  void 가리키는_기록을_돌려주고_공통_기능_영역은_지우지_못한다() throws Exception {
    mvc.perform(get("/api/v1/records/" + area + "/referrers").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/records/{record_id}/referrers"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].from_id").value(record))
        .andExpect(jsonPath("$.items[0].kind").value("요구"))
        .andExpect(jsonPath("$.items[0].trace_link_kind").value("관련"));

    String common =
        flows
            .body(mvc.perform(get("/api/v1/projects/" + project).cookie(admin)))
            .path("common_area_id")
            .asString();
    delete(common, 1, admin).andExpect(status().isUnprocessableContent());

    // 요구가 가리키는 기능 영역은 휴지통에 넣지 못한다 — 가리키는 요구 수를 알린다(거부도 감사에 남는다)
    long denied = count("select count(*) from mlaa.audit_log where decision = '거부'");
    delete(area, 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("요구 1건")));
    assertThat(count("select count(*) from mlaa.audit_log where decision = '거부'"))
        .isEqualTo(denied + 1);
    assertThat(
            count(
                "select count(*) from mlaa.record where id = '"
                    + area
                    + "' and trashed_at is null"))
        .isEqualTo(1);

    // 가리키는 요구를 먼저 휴지통에 넣으면 영역도 옮겨진다. 요구는 영역을 먼저 복원해야 돌아온다
    delete(record, 1, admin).andExpect(status().isOk());
    delete(area, 1, admin).andExpect(status().isOk());
    restore(record, 1).andExpect(status().isUnprocessableContent());
    restore(area, 1).andExpect(status().isOk());
    restore(record, 1).andExpect(status().isOk());
  }

  @Test
  void 보관한_프로젝트는_쓰기가_모두_거부되고_보관을_풀면_다시_쓴다() throws Exception {
    settings("{\"archived\":true,\"ver\":1}", viewer).andExpect(status().isForbidden());
    settings("{\"archived\":true,\"ver\":9}", admin).andExpect(status().isConflict());
    settings("{\"archived\":true,\"ver\":1}", admin)
        .andExpect(status().isOk())
        .andExpect(responseSchema("patch", "/api/v1/projects/{project_id}", 200))
        .andExpect(jsonPath("$.version").value(2));

    mvc.perform(get("/api/v1/projects/" + project).cookie(viewer))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/projects/{project_id}"))
        .andExpect(jsonPath("$.archived").value(true))
        .andExpect(jsonPath("$.version").value(2));
    mvc.perform(get("/api/v1/projects").cookie(admin))
        .andExpect(jsonPath("$.items[0].archived").value(true));
    mvc.perform(get("/api/v1/me/permissions").param("project_id", project).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/me/permissions"))
        .andExpect(jsonPath("$.project_archived").value(true));

    // 읽기는 된다
    mvc.perform(get("/api/v1/records/" + record).cookie(admin)).andExpect(status().isOk());

    // 기록 만들기 · 고치기 · 지우기 · 변경 요청 · 승인 열기 · 이름 바꾸기가 모두 거부된다
    long deniedBefore = count("select count(*) from mlaa.audit_log where decision = '거부'");
    createCall("새 요구").andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.put("/api/v1/records/" + record, "{\"base_version\":1,\"title\":\"고침\"}", admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("보관")));
    delete(record, 1, admin).andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/change-requests",
                """
                {"reason":"고친다","targets":[{"target_id":"%s","seen_ver":1,
                 "changes":[{"path":{"field":"title"},"new_value":"고침"}]}]}
                """
                    .formatted(record),
                admin))
        .andExpect(status().isUnprocessableContent());
    flows.grantApprover(postgres, admin, project);
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":1}"
                    .formatted(record),
                admin))
        .andExpect(status().isUnprocessableContent());
    settings("{\"name\":\"새 이름\",\"ver\":2}", admin).andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.audit_log where decision = '거부'"))
        .isGreaterThanOrEqualTo(deniedBefore + 6);
    assertThat(count("select count(*) from mlaa.record_version where rec_id = '" + record + "'"))
        .isEqualTo(1);

    // 보관을 풀면 다시 쓴다
    settings("{\"archived\":false,\"ver\":2}", admin)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(3));
    createCall("새 요구").andExpect(status().isCreated());
    settings("{\"name\":\"새 이름\",\"type\":\"공공\",\"ver\":3}", admin).andExpect(status().isOk());
    mvc.perform(get("/api/v1/projects/" + project).cookie(admin))
        .andExpect(jsonPath("$.name").value("새 이름"))
        .andExpect(jsonPath("$.type").value("공공"))
        .andExpect(jsonPath("$.archived").value(false));
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-PROJECT' and target_id = '"
                    + project
                    + "' and decision = '허용' and to_ver is not null"))
        .isEqualTo(3);
  }

  @Test
  void 승인된_적이_있는_기록은_휴지통_대신_폐기_버전이_되고_폐기_앞_상태로_복원된다() throws Exception {
    flows.grantApprover(postgres, admin, project);
    tools.jackson.databind.JsonNode challenge =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":1}"
                            .formatted(record),
                        admin))
                .andExpect(status().isCreated()));
    mvc.perform(
            flows.write(
                "/api/v1/approvals",
                "{\"challenge_id\":\"%s\",\"credential\":%s}"
                    .formatted(
                        challenge.path("id").asString(),
                        flows.assertion(adminDevice, challenge.path("public_key"))),
                admin))
        .andExpect(status().isCreated());

    // 지금 승인본이면 변경 요청으로만 — 지우지 않는다
    delete(record, 1, admin).andExpect(status().isUnprocessableContent());

    // 승인 뒤 고친 판(승인되지 않은 지금 버전)이 있으면 지우기는 상태 폐기의 새 버전이 된다
    Seeds.run(
        postgres,
        """
        insert into mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id, field_values)
        select rec_id, 2, org_id, false, '승인 뒤 고친 요구', origin, clock_timestamp(), def_ver, acc_id, field_values
        from mlaa.record_version where rec_id = '%s' and ver = 1
        """
            .formatted(record));
    delete(record, 2, admin).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(3));
    assertThat(
            count(
                "select count(*) from mlaa.record where id = '"
                    + record
                    + "' and trashed_at is null"))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.approved_version").value(1))
        .andExpect(jsonPath("$.field_values['req.status']").value("폐기"));
    delete(record, 3, admin).andExpect(status().isUnprocessableContent());

    // 복원은 폐기 앞 상태로 되돌린 새 버전 — 옛 버전은 그대로
    restore(record, 3).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(4));
    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
        .andExpect(jsonPath("$.field_values['req.status']").value("후보"));
    assertThat(count("select count(*) from mlaa.record_version where rec_id = '" + record + "'"))
        .isEqualTo(4);
  }
}
