package dev.mlaa.alm.design.detailed;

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
import java.sql.DriverManager;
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

/** 모듈 명세 — 모듈 요소와 그것을 가리키는 기록에서 모은 한 장, 그리고 책임 · 명세 글 쓰기의 권한 · 버전 · 감사 · 변경 요청 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ModuleSpecIntegrationTests {

  private static final String SPEC =
      "/api/v1/projects/{project_id}/detailed-design/modules/{module_id}";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private ClientPlatform ownerDevice;
  private Cookie admin;
  private Cookie viewer;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "설계 조직");
    ownerDevice = flows.lastDevice();
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project = newProject("설계 프로젝트");
    viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, viewer, Seeds.VIEWER_ROLE, project);
  }

  private String newProject(String name) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private String create(String in, String kind, String title, String values) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + in + "/records",
                        "{\"kind\":\"%s\",\"title\":\"%s\",\"field_values\":{%s}}"
                            .formatted(kind, title, values),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private String create(String kind, String title, String values) throws Exception {
    return create(project, kind, title, values);
  }

  private String element(String title, String kind, String more) throws Exception {
    return create(
        "아키텍처 요소", title, "\"ael.kind\":\"%s\",\"ael.phase\":\"목표\"%s".formatted(kind, more));
  }

  private static String parent(String id) {
    return ",\"ael.parent\":\"" + id + "\"";
  }

  /** 「다룸」 연결은 아직 화면 · API로 만드는 길이 없어, 계산만 확인하려고 DB에 직접 넣는다 */
  private void handles(String from, String table) throws Exception {
    try (var connection =
            DriverManager.getConnection(
                postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        var statement = connection.createStatement()) {
      int added =
          statement.executeUpdate(
              "insert into mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind, from_ver)"
                  + " select gen_random_uuid(), org_id, id, '%s', 1, '다룸', 1 from mlaa.record where id = '%s'"
                      .formatted(table, from));
      assertThat(added).isEqualTo(1);
    }
  }

  private void trash(String id) throws Exception {
    mvc.perform(flows.write("/api/v1/records/" + id + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
  }

  private JsonNode spec(Cookie session, String module) throws Exception {
    return flows.body(
        mvc.perform(
                get("/api/v1/projects/" + project + "/detailed-design/modules/" + module)
                    .cookie(session))
            .andExpect(status().isOk())
            .andExpect(responseSchema(SPEC)));
  }

  private JsonNode record(String id) throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/records/" + id).cookie(admin)).andExpect(status().isOk()));
  }

  private static List<String> texts(JsonNode array, String field) {
    List<String> out = new ArrayList<>();
    for (JsonNode item : array) {
      out.add(item.path(field).asString());
    }
    return out;
  }

  private long auditCount(String id) throws Exception {
    try (var connection =
            DriverManager.getConnection(
                postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        var rows =
            connection
                .createStatement()
                .executeQuery(
                    "select count(*) from mlaa.audit_log where decision = '허용' and target_id = '"
                        + id
                        + "'")) {
      rows.next();
      return rows.getLong(1);
    }
  }

  /** 책임 · 명세 글만 바꾸고 다른 칸은 그대로 보낸다 */
  private String save(JsonNode current, String responsibility, String spec) {
    var values = (tools.jackson.databind.node.ObjectNode) current.path("field_values").deepCopy();
    values.put("ael.resp", responsibility);
    values.put("ael.spec", spec);
    return "{\"base_version\":%d,\"title\":\"%s\",\"field_values\":%s}"
        .formatted(current.path("version").asInt(), current.path("title").asString(), values);
  }

  @Test
  void 모듈_요소와_가리키는_기록에서_한_장을_모으고_휴지통의_것은_뺀다() throws Exception {
    String frame = element("계층 틀", "규칙 틀", "");
    String layer = element("서비스 계층", "계층", parent(frame) + ",\"ael.folder\":\"service\"");
    String app =
        element(
            "서버 앱",
            "컨테이너",
            ",\"ael.frame\":\"%s\",\"ael.frame_ver\":1,\"ael.layout\":\"기능 먼저\"".formatted(frame));
    String group =
        element(
            "설계", "컴포넌트", ",\"ael.comp_kind\":\"묶음 폴더\",\"ael.folder\":\"design\"" + parent(app));
    String module =
        element(
            "상세 설계",
            "컴포넌트",
            ",\"ael.comp_kind\":\"모듈\",\"ael.folder\":\"detailed\",\"ael.resp\":\"상세 설계를 맡는다\""
                + parent(group));
    String other =
        element("기록", "컴포넌트", ",\"ael.comp_kind\":\"모듈\",\"ael.folder\":\"records\"" + parent(app));
    String face =
        element(
            "상세 설계 입구", "컴포넌트", ",\"ael.public\":\"공개\",\"ael.folder\":\"api\"" + parent(module));
    element("안쪽 구현", "컴포넌트", ",\"ael.public\":\"안쪽\"" + parent(module));
    create(
        "아키텍처 관계",
        "상세 설계 → 기록",
        "\"arl.from\":\"%s\",\"arl.to\":\"%s\",\"arl.kind\":\"허용 의존\"".formatted(module, other));
    String error =
        create(
            "오류 코드",
            "볼 수 없음",
            "\"erc.code\":\"not_visible\",\"erc.http\":\"404\",\"erc.message\":\"찾을 수 없습니다\"");
    String api =
        create(
            "API",
            "모듈 명세 읽기",
            ("\"api.method\":\"GET\",\"api.path\":\"/api/v1/modules/{id}\",\"api.module\":\"%s\","
                    + "\"api.perm\":\"P-VIEW-CONTENT\",\"ape_lines\":[{\"ape.err\":\"%s\"}]")
                .formatted(module, error));
    String gone =
        create(
            "API",
            "지운 경로",
            "\"api.method\":\"DELETE\",\"api.path\":\"/api/v1/gone\",\"api.module\":\"%s\""
                .formatted(module));
    String program =
        create(
            "프로그램 설계",
            "모듈 명세 서비스",
            "\"pgm.module\":\"%s\",\"pgm.layer\":\"%s\",\"pgm.kind\":\"서비스\""
                .formatted(module, layer));
    create("프로그램 설계", "종류 없는 프로그램", "\"pgm.module\":\"%s\"".formatted(module));
    String trashedProgram =
        create(
            "프로그램 설계", "지운 프로그램", "\"pgm.module\":\"%s\",\"pgm.kind\":\"서비스\"".formatted(module));
    String table =
        create("테이블", "기록", "\"tbl.lname\":\"기록\",\"tbl.type\":\"기본\",\"tbl.view\":\"둘 다\"");
    handles(api, table);
    handles(program, table);
    trash(gone);
    trash(trashedProgram);

    JsonNode got = spec(admin, module);
    assertThat(got.path("name").asString()).isEqualTo("상세 설계");
    assertThat(got.path("no").asString()).startsWith("AEL-");
    assertThat(got.path("version").asInt()).isEqualTo(1);
    assertThat(got.path("state").asString()).isEqualTo("초안");
    assertThat(got.path("responsibility").asString()).isEqualTo("상세 설계를 맡는다");
    assertThat(got.has("spec")).isFalse();
    assertThat(got.path("folder").asString()).isEqualTo("detailed");
    assertThat(got.path("group").asString()).isEqualTo("설계");
    assertThat(got.path("container").asString()).isEqualTo("서버 앱");
    assertThat(got.path("frame").asString()).isEqualTo("계층 틀");
    assertThat(got.path("frame_version").asInt()).isEqualTo(1);
    assertThat(got.path("layout").asString()).isEqualTo("기능 먼저");
    assertThat(texts(got.path("layers"), "name")).containsExactly("서비스 계층");
    assertThat(texts(got.path("public_elements"), "id")).containsExactly(face);
    assertThat(got.path("public_elements").get(0).path("element_kind").asString())
        .isEqualTo("컴포넌트");
    assertThat(texts(got.path("apis"), "id")).containsExactly(api);
    assertThat(got.path("apis").get(0).path("permission").asString()).isEqualTo("P-VIEW-CONTENT");
    assertThat(got.path("api_total").asInt()).isEqualTo(1);
    assertThat(texts(got.path("errors"), "code")).containsExactly("not_visible");
    assertThat(got.path("errors").get(0).path("http").asString()).isEqualTo("404");
    assertThat(got.path("error_total").asInt()).isEqualTo(1);
    assertThat(texts(got.path("tables"), "from_id")).containsExactlyInAnyOrder(api, program);
    assertThat(texts(got.path("tables"), "table_name")).containsOnly("기록");
    assertThat(got.path("table_total").asInt()).isEqualTo(2);
    assertThat(texts(got.path("programs"), "name")).containsExactly("모듈 명세 서비스", "종류 없는 프로그램");
    assertThat(got.path("programs").get(0).path("layer").asString()).isEqualTo("서비스 계층");
    assertThat(got.path("program_total").asInt()).isEqualTo(2);
    assertThat(texts(got.path("program_kinds"), "kind")).containsExactlyInAnyOrder("서비스", "");
    assertThat(texts(got.path("prior_modules"), "id")).containsExactly(other);
    assertThat(got.path("next_modules").size()).isZero();

    // 기대는 쪽에서 보면 뒤따르는 모듈이다
    JsonNode reverse = spec(viewer, other);
    assertThat(texts(reverse.path("next_modules"), "id")).containsExactly(module);
    assertThat(reverse.path("prior_modules").size()).isZero();
    assertThat(reverse.has("group")).isFalse();
    assertThat(reverse.path("programs").size()).isZero();
  }

  @Test
  void 모듈이_아니거나_다른_프로젝트거나_휴지통이면_보이지_않는다() throws Exception {
    String app = element("서버 앱", "컨테이너", "");
    String folder = element("설계", "컴포넌트", ",\"ael.comp_kind\":\"묶음 폴더\"" + parent(app));
    String module = element("상세 설계", "컴포넌트", ",\"ael.comp_kind\":\"모듈\"" + parent(app));
    String elsewhere = newProject("다른 프로젝트");
    String outside =
        create(
            elsewhere,
            "아키텍처 요소",
            "밖 모듈",
            "\"ael.kind\":\"컴포넌트\",\"ael.phase\":\"목표\",\"ael.comp_kind\":\"모듈\"");
    String gone = element("지운 모듈", "컴포넌트", ",\"ael.comp_kind\":\"모듈\"" + parent(app));
    trash(gone);

    spec(admin, module);
    for (String id : List.of(app, folder, outside, gone)) {
      mvc.perform(
              get("/api/v1/projects/" + project + "/detailed-design/modules/" + id).cookie(admin))
          .andExpect(status().isNotFound());
    }
    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");
    mvc.perform(
            get("/api/v1/projects/" + project + "/detailed-design/modules/" + module)
                .cookie(stranger))
        .andExpect(status().isNotFound());
  }

  @Test
  void 책임과_명세_글은_쓰기_권한이_있어야_저장되고_승인본은_변경_요청으로만_바뀐다() throws Exception {
    String app = element("서버 앱", "컨테이너", "");
    String module =
        element(
            "상세 설계", "컴포넌트", ",\"ael.comp_kind\":\"모듈\",\"ael.folder\":\"detailed\"" + parent(app));

    // 읽기 계정은 읽을 수 있지만 고치지 못한다
    spec(viewer, module);
    JsonNode first = record(module);
    mvc.perform(flows.put("/api/v1/records/" + module, save(first, "맡는 일", "설정 없음"), viewer))
        .andExpect(status().isForbidden());
    assertThat(record(module).path("version").asInt()).isEqualTo(1);

    long before = auditCount(module);
    mvc.perform(
            flows.put(
                "/api/v1/records/" + module, save(first, "상세 설계를 맡는다", "성능 예산: 200ms"), admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(2));
    assertThat(auditCount(module)).isEqualTo(before + 1);
    JsonNode saved = spec(admin, module);
    assertThat(saved.path("version").asInt()).isEqualTo(2);
    assertThat(saved.path("responsibility").asString()).isEqualTo("상세 설계를 맡는다");
    assertThat(saved.path("spec").asString()).isEqualTo("성능 예산: 200ms");
    // 다른 칸은 그대로
    assertThat(saved.path("folder").asString()).isEqualTo("detailed");
    assertThat(saved.path("container").asString()).isEqualTo("서버 앱");

    // 승인되면 바로 저장하지 못하고 변경 요청으로 올린다
    approve(module, 2);
    assertThat(spec(admin, module).path("state").asString()).isEqualTo("승인");
    JsonNode approved = record(module);
    mvc.perform(flows.put("/api/v1/records/" + module, save(approved, "바로 고침", ""), admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/change-requests",
                """
                {"reason":"책임을 다듬는다","targets":[{"target_id":"%s","seen_ver":2,"changes":[{"path":{"field":"ael.resp"},"new_value":"상세 설계 전체를 맡는다"}]}]}
                """
                    .formatted(module),
                admin))
        .andExpect(status().isCreated());
    JsonNode still = spec(admin, module);
    assertThat(still.path("version").asInt()).isEqualTo(2);
    assertThat(still.path("responsibility").asString()).isEqualTo("상세 설계를 맡는다");
  }

  private void approve(String id, int version) throws Exception {
    JsonNode opened =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"기록(종류 무관)\",\"target_id\":\"%s\",\"target_version\":%d}"
                            .formatted(id, version),
                        owner))
                .andExpect(status().isCreated()));
    mvc.perform(
            flows.write(
                "/api/v1/approvals",
                "{\"challenge_id\":\"%s\",\"credential\":%s}"
                    .formatted(
                        opened.path("id").asString(),
                        flows.assertion(ownerDevice, opened.path("public_key"))),
                owner))
        .andExpect(status().isCreated());
  }
}
