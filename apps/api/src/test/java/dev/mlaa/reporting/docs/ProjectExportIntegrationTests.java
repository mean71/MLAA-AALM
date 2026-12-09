package dev.mlaa.reporting.docs;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 프로젝트 전체 내보내기 — 읽을 수 있는 자료를 한 파일로, 다른 프로젝트 · 개인정보는 없이. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ProjectExportIntegrationTests {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private Cookie outsider;
  private String project;
  private String other;
  private String first;
  private String second;
  private String trashed;
  private String foreign;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    outsider = flows.workSession(owner, "outsider@example.test", Seeds.MEMBER_ROLE);
    project = newProject("내보내기 프로젝트");
    other = newProject("다른 프로젝트");
    String area = flows.functionArea(admin, project);
    String otherArea = flows.functionArea(admin, other);
    first = requirement(project, area, "패스키로 로그인한다", true);
    second = requirement(project, area, "로그아웃한다", false);
    trashed = requirement(project, area, "지울 요구", false);
    foreign = requirement(other, otherArea, "다른 프로젝트의 요구", false);
    link(first, second);
    // 다른 프로젝트로 건 링크 — 내보내기에는 들지 않는다
    mvc.perform(
        flows.write(
            "/api/v1/trace-links",
            "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                .formatted(first, foreign),
            admin));
    mvc.perform(
            flows.write("/api/v1/records/" + trashed + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
  }

  private String newProject(String name) throws Exception {
    String id =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    flows.grantApprover(postgres, admin, id);
    return id;
  }

  private String requirement(String in, String area, String title, boolean criteria)
      throws Exception {
    String lines =
        criteria
            ? "{\"client_line_key\":\"a\",\"aci.text\":\"등록한 패스키로 로그인된다\",\"aci.line_no\":\"1-1\","
                + "\"aci.line_kind\":\"수용 기준\",\"aci.release\":\"R1\",\"aci.moscow\":\"필수\","
                + "\"aci.cleanup\":\"정리됨\",\"verify_methods\":[\"시험\"]}"
            : "";
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + in + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1,"rqa.area":[],"aci_lines":[%s]}}
                        """
                            .formatted(title, area, lines),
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

  private String exportText(String of, Cookie who) throws Exception {
    return mvc.perform(get("/api/v1/projects/" + of + "/export").cookie(who))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(StandardCharsets.UTF_8);
  }

  private int listed(String kind, boolean trash) throws Exception {
    return flows
        .body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/records")
                        .param("kind", kind)
                        .param("trash", String.valueOf(trash))
                        .param("size", "1")
                        .cookie(admin))
                .andExpect(status().isOk()))
        .path("total")
        .asInt();
  }

  private static JsonNode section(JsonNode file, String id) {
    for (JsonNode section : file.path("sections")) {
      if (section.path("id").asString().equals(id)) {
        return section;
      }
    }
    return null;
  }

  @Test
  void 내보내기가_성공하면_누가_어느_프로젝트를_몇_줄_받았는지_감사_한_줄이_남는다() throws Exception {
    String sql =
        "select count(*) from mlaa.audit_log where action_id = 'P-REVIEW-EXPORT'"
            + " and decision = '허용' and target_id = '%s'";
    assertThat(Seeds.count(postgres, sql.formatted(project))).isZero();

    JsonNode file = JSON.readTree(exportText(project, admin));

    assertThat(Seeds.count(postgres, sql.formatted(project))).isEqualTo(1);
    long lines = 0;
    for (JsonNode section : file.path("sections")) {
      lines += section.path("count").asLong();
    }
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-REVIEW-EXPORT'"
                    + " and target_id = '%s' and acc_id is not null and basis like '%%줄=%d'"
                        .formatted(project, lines)))
        .isEqualTo(1);
    // 권한이 없어 404인 요청은 허용 줄을 남기지 않는다
    mvc.perform(get("/api/v1/projects/" + project + "/export").cookie(outsider))
        .andExpect(status().isNotFound());
    assertThat(Seeds.count(postgres, sql.formatted(project))).isEqualTo(1);
  }

  @Test
  void 머리에_양식_버전과_프로젝트와_종류별_건수가_있고_문서_보기_칸_이름을_따른다() throws Exception {
    JsonNode file = JSON.readTree(exportText(project, admin));
    assertThat(file.path("format_version").asInt()).isEqualTo(1);
    assertThat(file.path("form").asString()).isEqualTo("project-export");
    assertThat(file.path("form_name").asString()).isEqualTo("프로젝트 전체");
    assertThat(file.path("project_id").asString()).isEqualTo(project);
    assertThat(file.path("project_name").asString()).isEqualTo("내보내기 프로젝트");
    assertThat(file.path("generated_at").asString()).isNotBlank();
    assertThat(file.path("review_copy").asBoolean()).isTrue();
    assertThat(file.path("missing_kinds").size()).isZero();
    // 화면 목록이 보이는 건수 = 담긴 건수(휴지통 밖 + 안)
    int visible = listed("요구", false) + listed("요구", true);
    assertThat(visible).isEqualTo(3);
    assertThat(file.path("summary").path("요구").asInt()).isEqualTo(visible);
    assertThat(file.path("trashed_summary").path("요구").asInt()).isEqualTo(1);
    JsonNode rows = section(file, "record:요구").path("rows");
    assertThat(rows.size()).isEqualTo(visible);
    assertThat(section(file, "record:요구").path("count").asInt()).isEqualTo(visible);
    // 휴지통의 기록은 표시와 함께
    Set<String> trashedIds = new HashSet<>();
    Set<String> ids = new HashSet<>();
    for (JsonNode row : rows) {
      ids.add(row.path("id").asString());
      if (!row.path("trashed_at").isMissingNode() && !row.path("trashed_at").isNull()) {
        trashedIds.add(row.path("id").asString());
      }
    }
    assertThat(trashedIds).containsExactly(trashed);
    assertThat(ids).contains(first, second, trashed);
    // 딸린 줄(수용 기준)까지 읽은 그대로
    for (JsonNode row : rows) {
      if (row.path("id").asString().equals(first)) {
        assertThat(row.path("field_values").path("aci_lines").size()).isEqualTo(1);
      }
    }
    // 기록 밖 자료 — 이 프로젝트 안의 링크만
    // 요구 셋이 기능 영역에 속하는 링크 셋(자동)과 직접 건 링크 하나 — 다른 프로젝트로 건 링크는 없다
    JsonNode links = section(file, "trace_links").path("rows");
    assertThat(file.path("summary").path("추적 링크").asInt()).isEqualTo(4).isEqualTo(links.size());
    Set<String> ends = new HashSet<>();
    for (JsonNode edge : links) {
      ends.add(edge.path("from_id").asString() + ">" + edge.path("to_id").asString());
      assertThat(edge.path("to_id").asString()).isNotEqualTo(foreign);
      assertThat(edge.path("from_id").asString()).isNotEqualTo(foreign);
    }
    assertThat(ends).contains(first + ">" + second);
  }

  @Test
  void 다른_프로젝트의_것과_개인정보와_비밀값_모양은_파일에_없다() throws Exception {
    String text = exportText(project, admin);
    assertThat(text).doesNotContain(foreign).doesNotContain(other).doesNotContain("다른 프로젝트");
    assertThat(text)
        .doesNotContain("example.test")
        .doesNotContain("@")
        .doesNotContain("email")
        .doesNotContain("passkey")
        .doesNotContain("credential")
        .doesNotContain("password")
        .doesNotContain("token");
    // 다른 프로젝트의 파일에는 이 프로젝트의 것이 없다
    String theirs = exportText(other, admin);
    assertThat(theirs).doesNotContain(first).doesNotContain(second).doesNotContain(trashed);
    // 다른 프로젝트의 링크는 그 프로젝트 안의 것(요구 → 기능 영역) 하나뿐이다
    assertThat(JSON.readTree(theirs).path("summary").path("추적 링크").asInt()).isEqualTo(1);
  }

  @Test
  void 읽을_권한이_없는_사람과_모르는_프로젝트는_찾을_수_없다() throws Exception {
    mvc.perform(get("/api/v1/projects/" + project + "/export").cookie(outsider))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/00000000-0000-7000-8000-00000000dead/export").cookie(admin))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/" + project + "/export"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void 파일로_내려받도록_머리를_단다() throws Exception {
    var response =
        mvc.perform(get("/api/v1/projects/" + project + "/export").cookie(admin))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse();
    assertThat(response.getHeader("Content-Disposition")).startsWith("attachment");
    assertThat(response.getContentType()).startsWith("application/json");
    assertThat(response.getHeader("Cache-Control")).contains("no-store");
  }
}
