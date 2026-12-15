package dev.mlaa.reporting.docs;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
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
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 요구사항 추적표 · 기록의 낡은 링크 · 가리키는 기록 · 프로젝트 이력 — 요구 하나를 고쳐 승인하면 그것을 가리키던 요구가 추적표에 낡은 버전 참조로 보이고, 그 일이
 * 프로젝트 이력에 남는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class TraceDocumentIntegrationTests {

  private static final String TRACE = "요구사항 추적표";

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
  private String first;
  private String second;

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
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"추적 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
    first = requirement("첫 요구", area);
    second = requirement("둘째 요구", area);
  }

  private String requirement(String title, String group) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1}}
                        """
                            .formatted(title, group),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private void link(String from, String to) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                    .formatted(from, to),
                admin))
        .andExpect(status().isCreated());
  }

  private void edit(String recordId, int baseVersion, String title) throws Exception {
    mvc.perform(
            flows.put(
                "/api/v1/records/" + recordId,
                """
                {"base_version":%d,"title":"%s","field_values":{"req.driver":false,"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(baseVersion, title, area),
                admin))
        .andExpect(status().isOk());
  }

  private void approve(String record, int version) throws Exception {
    JsonNode opened =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":%d}"
                            .formatted(record, version),
                        admin))
                .andExpect(status().isCreated()));
    mvc.perform(
            flows.write(
                "/api/v1/approvals",
                "{\"challenge_id\":\"%s\",\"credential\":%s}"
                    .formatted(
                        opened.path("id").asString(),
                        flows.assertion(adminDevice, opened.path("public_key"))),
                admin))
        .andExpect(status().isCreated());
  }

  private JsonNode trace() throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/projects/" + project + "/documents/" + TRACE).cookie(admin))
            .andExpect(status().isOk())
            .andExpect(responseSchema("/api/v1/projects/{project_id}/documents/{form}")));
  }

  /** 기능 영역 절에서 그 요구의 줄 */
  private static JsonNode row(JsonNode document, String recordId) {
    for (JsonNode section : document.path("sections")) {
      for (JsonNode row : section.path("rows")) {
        if (recordId.equals(row.path("sources").path("no").path(0).path("record_id").asString())) {
          return row;
        }
      }
    }
    throw new AssertionError("줄이 없다: " + recordId);
  }

  @Test
  void 요구를_고쳐_승인하면_가리키던_요구가_추적표에_낡은_버전_참조로_보이고_이력에_남는다() throws Exception {
    link(first, second);
    JsonNode before = trace();
    assertThat(before.path("form_name").asString()).isEqualTo(TRACE);
    assertThat(before.path("summary").path("낡은 버전 참조").asInt()).isZero();
    JsonNode firstRow = row(before, first);
    assertThat(firstRow.path("cells").path("related").asString()).startsWith("관련 ");
    assertThat(firstRow.path("cells").path("related").asString()).doesNotContain("낡음");
    assertThat(firstRow.path("sources").path("related").path(0).path("record_id").asString())
        .isEqualTo(second);
    // 이을 종류의 기록이 아직 없는 열은 지어 채우지 않는다
    assertThat(firstRow.path("empty_reasons").path("screen").asString()).isEqualTo("미연결");
    assertThat(firstRow.path("cells").path("state").asString()).isEqualTo("후보");
    assertThat(firstRow.path("cells").path("approved_ver").asString()).isEqualTo("없음 — 승인 전");

    // 둘째 요구를 고쳐 버전 2로 승인한다
    edit(second, 1, "둘째 요구(고침)");
    approve(second, 2);

    JsonNode after = trace();
    assertThat(after.path("summary").path("낡은 버전 참조").asInt()).isEqualTo(1);
    assertThat(after.path("summary").path("낡은 연결").asInt()).isEqualTo(1);
    assertThat(after.path("summary").path("승인된 요구 수").asInt()).isEqualTo(1);
    JsonNode stale = row(after, first);
    assertThat(stale.path("cells").path("related").asString()).contains("낡음(지금 v2)");
    assertThat(stale.path("cells").path("note").asString()).contains("낡은 버전 참조 1");
    assertThat(row(after, second).path("cells").path("state").asString()).isEqualTo("승인");
    assertThat(row(after, second).path("cells").path("approved_ver").asString()).isEqualTo("v2");

    // 기록의 낡은 링크 — 그 상대가 원인인 열린 재확인 대상 표지와 함께
    mvc.perform(get("/api/v1/records/" + first + "/stale-links").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/records/{record_id}/stale-links"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].to_id").value(second))
        .andExpect(jsonPath("$.items[0].to_ver").value(1))
        .andExpect(jsonPath("$.items[0].version_file_ver").value(2))
        .andExpect(jsonPath("$.items[0].stale").value(true))
        .andExpect(jsonPath("$.items[0].impacted").value(true))
        .andExpect(jsonPath("$.items[0].target_id").value(first))
        .andExpect(jsonPath("$.items[0].close").doesNotExist());
    mvc.perform(get("/api/v1/records/" + second + "/stale-links").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));

    // 가리키는 기록 — 둘째 요구를 첫 요구가 버전 1로 가리킨다
    mvc.perform(get("/api/v1/records/" + second + "/referrers").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/records/{record_id}/referrers"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].from_id").value(first))
        .andExpect(jsonPath("$.items[0].kind").value("요구"))
        .andExpect(jsonPath("$.items[0].title").value("첫 요구"))
        .andExpect(jsonPath("$.items[0].trace_link_kind").value("관련"))
        .andExpect(jsonPath("$.items[0].to_ver").value(1))
        .andExpect(jsonPath("$.items[0].target_id").value(first));
    mvc.perform(get("/api/v1/records/" + second + "/referrers").param("q", "없는 글").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get("/api/v1/records/" + second + "/referrers").param("to_id", first).cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + second + "/referrers").param("size", "7").cookie(admin))
        .andExpect(status().isUnprocessableContent());

    // 프로젝트 이력 — 프로젝트 안 요구의 사건까지 모인다(대상 = 프로젝트만이면 보이지 않던 것)
    JsonNode history =
        flows.body(
            mvc.perform(
                    get("/api/v1/audit-logs")
                        .param("project_id", project)
                        .param("size", "100")
                        .cookie(admin))
                .andExpect(status().isOk())
                .andExpect(responseSchema("/api/v1/audit-logs")));
    List<String> targets = new ArrayList<>();
    history.path("items").forEach(item -> targets.add(item.path("target_id").asString()));
    assertThat(targets).contains(project, first, second);
    JsonNode onlyProject =
        flows.body(
            mvc.perform(get("/api/v1/audit-logs").param("target_id", project).cookie(admin))
                .andExpect(status().isOk()));
    assertThat(history.path("total").asInt()).isGreaterThan(onlyProject.path("total").asInt());
    // 프로젝트와 대상을 함께 주면 거부, 기록 ID를 프로젝트로 주면 없는 것
    mvc.perform(
            get("/api/v1/audit-logs")
                .param("project_id", project)
                .param("target_id", first)
                .cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/audit-logs").param("project_id", first).cookie(admin))
        .andExpect(status().isNotFound());
  }

  @Test
  void 미추적_항목_수는_요구_목록의_없음_수와_같고_폐기_요구는_싣지_않는다() throws Exception {
    // 폐기한 요구는 요구 목록 기본 범위처럼 빠진다
    String dropped = requirement("버릴 요구", area);
    mvc.perform(
            flows.put(
                "/api/v1/records/" + dropped,
                """
                {"base_version":1,"title":"버릴 요구","field_values":{"req.driver":false,"req.class":"기능",
                 "req.status":"폐기","req.group":"%s","req.order":1}}
                """
                    .formatted(area),
                admin))
        .andExpect(status().isOk());
    JsonNode list =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/requirements").cookie(admin))
                .andExpect(status().isOk()));
    JsonNode summary = trace().path("summary");
    assertThat(summary.path("요구 수").asInt()).isEqualTo(list.path("total").asInt()).isEqualTo(2);
    for (String gap : List.of("검증 방법 없음", "시험 케이스 없음", "받은 설계 없음")) {
      assertThat(summary.path(gap).asInt()).as(gap).isEqualTo(list.path("gaps").path(gap).asInt());
    }
    // 설계 기록이 없으니 받은 설계 없음은 모든 요구
    assertThat(summary.path("받은 설계 없음").asInt()).isEqualTo(2);
  }

  @Test
  void 절마다_50줄씩_싣고_다음_쪽은_그_절의_커서로_읽는다() throws Exception {
    for (int i = 0; i < 49; i++) {
      requirement("더 많은 요구 " + i, area);
    }
    // 기능 영역 칸이 빈 옛 자료 — 「기능 영역 미정」 절로 모인다
    String unassigned = requirement("영역 없는 요구", area);
    Seeds.run(
        postgres,
        "set session_replication_role = replica; "
            + "update mlaa.record_version set field_values = field_values - 'req.group' where rec_id = '"
            + unassigned
            + "'; set session_replication_role = origin");
    JsonNode document = trace();
    JsonNode areaSection = null;
    JsonNode noArea = null;
    for (JsonNode section : document.path("sections")) {
      if (section.path("id").asString().equals(area)) {
        areaSection = section;
      }
      if (section.path("id").asString().equals("unassigned")) {
        noArea = section;
      }
    }
    assertThat(areaSection).isNotNull();
    assertThat(areaSection.path("rows")).hasSize(50);
    assertThat(areaSection.path("title").asString()).endsWith("(51)");
    String cursor = areaSection.path("next_cursor").asString();
    assertThat(cursor).isEqualTo("50");
    assertThat(noArea).isNotNull();
    assertThat(
            noArea
                .path("rows")
                .path(0)
                .path("sources")
                .path("no")
                .path(0)
                .path("record_id")
                .asString())
        .isEqualTo(unassigned);
    assertThat(document.path("summary").path("요구 수").asInt()).isEqualTo(52);

    JsonNode next =
        flows.body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/documents/" + TRACE)
                        .param("section", area)
                        .param("cursor", cursor)
                        .cookie(admin))
                .andExpect(status().isOk())
                .andExpect(responseSchema("/api/v1/projects/{project_id}/documents/{form}")));
    assertThat(next.path("sections")).hasSize(1);
    assertThat(next.path("sections").path(0).path("rows")).hasSize(1);
    assertThat(next.path("sections").path(0).has("next_cursor")).isFalse();
    mvc.perform(
            get("/api/v1/projects/" + project + "/documents/" + TRACE)
                .param("section", area)
                .param("cursor", "글자")
                .cookie(admin))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 볼_수_없는_사람과_다른_조직에는_없는_것으로_답한다() throws Exception {
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/projects/" + project + "/documents/" + TRACE).cookie(member))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + first + "/stale-links").cookie(member))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + first + "/referrers").cookie(member))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/audit-logs").param("project_id", project).cookie(member))
        .andExpect(status().is4xxClientError());
    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");
    Cookie strangerWork = flows.workSession(stranger, "worker@example.test", Seeds.ORG_ADMIN_ROLE);
    mvc.perform(get("/api/v1/projects/" + project + "/documents/" + TRACE).cookie(strangerWork))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + first + "/referrers").cookie(strangerWork))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/audit-logs").param("project_id", project).cookie(strangerWork))
        .andExpect(status().isNotFound());
  }
}
