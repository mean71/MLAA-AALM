package dev.mlaa.foundation.records;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.foundation.records.spi.KindSource;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import dev.mlaa.reporting.docs.service.FormSource;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 기록 엔진이 종류와 무관하게 도는가 — 시험 자원에만 둔 종류 하나(종류 정의 · 줄 표 대응 · 문서 양식 정의만 더함)로 만들기 · 고치기 · 버전 · 비교 · 딸린 줄
 * · 종류 규칙 채우기 · 승인 · 변경 요청 · 결재 요청 · 담당 · 문서 양식 · 여러 기록 한 처리를 돌려 본다. 제품 코드에는 이 종류의 이름이 없다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class, KindEngineIntegrationTests.TestKinds.class})
class KindEngineIntegrationTests {

  private static final String KIND = "헌장";

  /** 시험 자원의 종류 · 양식 정의를 등록부에 더한다(이 시험의 앱에만) */
  @TestConfiguration
  static class TestKinds {
    @Bean
    KindSource testKinds() {
      return () -> List.of(new ClassPathResource("test-kinds/charter.json"));
    }

    @Bean
    FormSource testForms() {
      return () -> List.of(new ClassPathResource("test-forms/charter-list.json"));
    }
  }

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

  @BeforeEach
  void seed() throws Exception {
    // 시험 종류의 줄 표 — 종류마다 따로 두는 줄 표와 같은 꼴(기록 · 버전 · 줄 ID · 조직 + 칸)
    Seeds.run(
        postgres,
        """
        create table if not exists mlaa.test_charter_line (
          rec_id uuid not null, ver integer not null, no integer not null, org_id uuid not null,
          text text not null, line_order integer not null, tags text[] not null default '{}',
          primary key (rec_id, ver, no));
        grant select, insert on mlaa.test_charter_line to mlaa_app;
        """);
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
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"엔진 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
  }

  private static String line(String key, String text, int order) {
    return "{\"client_line_key\":\"%s\",\"cl.text\":\"%s\",\"cl.order\":%d,\"cl.tags\":[\"가\"]}"
        .formatted(key, text, order);
  }

  private String charter(String title, String lines) {
    return """
    {"kind":"헌장","title":"%s","field_values":{"ch.status":"작성","ch.area":"%s","ch_lines":[%s]}}
    """
        .formatted(title, area, lines);
  }

  private JsonNode create(String body) throws Exception {
    return flows.body(
        mvc.perform(flows.write("/api/v1/projects/" + project + "/records", body, admin))
            .andExpect(status().isCreated()));
  }

  private JsonNode read(String id) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/records/" + id).cookie(admin)));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  @Test
  void 종류_정의만으로_만들고_고치고_버전을_비교한다() throws Exception {
    JsonNode saved = create(charter("첫 헌장", line("a", "목적을 적는다", 1) + "," + line("b", "범위", 2)));
    String id = saved.path("id").asString();
    assertThat(saved.path("version").asInt()).isEqualTo(1);
    assertThat(saved.path("line_keys")).hasSize(2);
    JsonNode first = read(id);
    assertThat(first.path("no").asString()).isEqualTo("CH-001");
    JsonNode lines = first.path("field_values").path("ch_lines");
    assertThat(lines).hasSize(2);
    assertThat(lines.get(0).path("cl.text").asString()).isEqualTo("목적을 적는다");
    assertThat(lines.get(0).path("cl.tags").get(0).asString()).isEqualTo("가");
    assertThat(first.path("line_counts").path("ch_lines").asInt()).isEqualTo(2);
    int kept = lines.get(0).path("line_id").asInt();
    int dropped = lines.get(1).path("line_id").asInt();

    // 줄 하나는 고치고 하나는 빼고 새 줄을 더한다 — 고친 줄의 ID는 그대로, 새 줄은 새 ID
    JsonNode second =
        flows.body(
            mvc.perform(
                    flows.put(
                        "/api/v1/records/" + id,
                        """
                        {"base_version":1,"title":"첫 헌장","field_values":{"ch.status":"작성","ch.area":"%s",
                         "ch.note":"고침","ch_lines":[{"line_id":%d,"cl.text":"목적을 고친다","cl.order":1},%s]}}
                        """
                            .formatted(area, kept, line("c", "새 줄", 3)),
                        admin))
                .andExpect(status().isOk()));
    assertThat(second.path("version").asInt()).isEqualTo(2);
    int added = second.path("line_keys").get(0).path("line_id").asInt();
    assertThat(added).isNotIn(kept, dropped);
    JsonNode now = read(id).path("field_values").path("ch_lines");
    assertThat(now.get(0).path("line_id").asInt()).isEqualTo(kept);
    assertThat(now.get(0).path("cl.tags")).isEmpty();
    // 버전 1의 줄은 그대로 남는다
    assertThat(count("select count(*) from mlaa.test_charter_line where ver = 1")).isEqualTo(2);
    // 뺀 줄의 ID는 다시 받지 않는다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":2,"title":"첫 헌장","field_values":{"ch.status":"작성","ch.area":"%s",
                 "ch_lines":[{"line_id":%d,"cl.text":"되살림","cl.order":1}]}}
                """
                    .formatted(area, added + 7),
                admin))
        .andExpect(status().isUnprocessableContent());
    // 본 버전이 낡으면 충돌
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                "{\"base_version\":1,\"field_values\":{\"ch.status\":\"작성\",\"ch.area\":\"%s\"}}"
                    .formatted(area),
                admin))
        .andExpect(status().isConflict());

    mvc.perform(get("/api/v1/records/" + id + "/versions").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(2));
    JsonNode diff =
        flows.body(
            mvc.perform(
                    get("/api/v1/records/" + id + "/versions/compare")
                        .param("from_version", "1")
                        .param("to_version", "2")
                        .cookie(admin))
                .andExpect(status().isOk()));
    assertThat(diff.toString()).contains("ch.note").contains("목적을 고친다");
    // 칸이 다른 기록을 가리키면 추적 링크다(종류 정의의 링크 종류)
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where from_id = '"
                    + id
                    + "' and to_id = '"
                    + area
                    + "' and ended_at is null"))
        .isEqualTo(1);
    // 기록 목록도 종류와 무관하게 줄 수를 싣는다
    mvc.perform(get("/api/v1/projects/" + project + "/records").param("kind", KIND).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].line_counts.ch_lines").value(2));
  }

  @Test
  void 프로젝트를_만든_뒤_더한_종류는_첫_기록을_쓸_때_규칙이_채워진다() throws Exception {
    // 프로젝트를 만들 때 종류 정의마다 규칙이 들어간다
    assertThat(
            count(
                "select count(*) from mlaa.record_kind_rule where project_id = '"
                    + project
                    + "' and kind = '헌장' and prefix = 'CH-' and digits = 3"))
        .isEqualTo(1);
    // 이 종류가 프로젝트를 만든 뒤에 더해졌다고 치고 규칙을 지운다
    Seeds.run(
        postgres,
        "delete from mlaa.record_number_counter where kind = '헌장';"
            + "delete from mlaa.record_kind_rule where kind = '헌장';");
    String id = create(charter("나중 헌장", "")).path("id").asString();
    assertThat(read(id).path("no").asString()).isEqualTo("CH-001");
    assertThat(count("select count(*) from mlaa.record_kind_rule where kind = '헌장'")).isEqualTo(1);
  }

  private String approval(String kind, String id, int version, String impact) throws Exception {
    JsonNode opened =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"%s\",\"target_id\":\"%s\",\"target_version\":%d%s}"
                            .formatted(kind, id, version, impact),
                        admin))
                .andExpect(status().isCreated()));
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approvals",
                        "{\"challenge_id\":\"%s\",\"credential\":%s}"
                            .formatted(
                                opened.path("id").asString(),
                                flows.assertion(adminDevice, opened.path("public_key"))),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  @Test
  void 승인과_변경_요청_결재_요청_담당이_종류_정의대로_된다() throws Exception {
    String id = create(charter("승인 헌장", line("a", "처음 줄", 1))).path("id").asString();
    int lineId = read(id).path("field_values").path("ch_lines").get(0).path("line_id").asInt();
    // 결재 요청 — 종류 정의가 허락한 종류
    mvc.perform(
            flows.write(
                "/api/v1/records/" + id + "/approval-requests", "{\"target_version\":1}", admin))
        .andExpect(status().isCreated());
    // 담당 — 종류 정의가 허락한 종류
    String member;
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'admin@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id + "/assignment",
                "{\"member_id\":\"%s\",\"current_assignment_id\":null}".formatted(member),
                admin))
        .andExpect(status().isOk());

    approval("기록(종류 무관)", id, 1, "");
    assertThat(read(id).path("approved_version").asInt()).isEqualTo(1);
    // 승인본은 직접 고치지 못한다
    mvc.perform(flows.put("/api/v1/records/" + id, "{\"base_version\":1,\"title\":\"바꿈\"}", admin))
        .andExpect(status().isUnprocessableContent());

    // 변경 요청 — 줄의 칸 하나를 「칸 경로 → 새 값」으로
    Cookie proposer = flows.workSession(owner, "proposer@example.test", Seeds.MEMBER_ROLE);
    String proposerAccount =
        flows.body(mvc.perform(get("/api/v1/me").cookie(proposer))).path("id").asString();
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants",
                flows.grantWithApproval(
                    """
                    {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
                    """
                        .formatted(proposerAccount, Seeds.PROJECT_MEMBER_ROLE, project),
                    owner),
                owner))
        .andExpect(status().isCreated());
    String request =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/change-requests",
                            """
                            {"reason":"줄을 고친다","targets":[{"target_id":"%s","seen_ver":1,"changes":[
                             {"path":{"array":"ch_lines","line_id":%d,"field":"cl.text"},"new_value":"고친 줄"}]}]}
                            """
                                .formatted(id, lineId),
                            proposer))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String fingerprint =
        flows
            .body(
                mvc.perform(
                    get("/api/v1/change-requests/" + request + "/impact-preview").cookie(admin)))
            .path("fingerprint")
            .asString();
    String approved =
        approval("변경 요청", request, 1, ",\"impact_fingerprint\":\"" + fingerprint + "\"");
    mvc.perform(
            flows.write(
                "/api/v1/change-requests/" + request + "/apply",
                "{\"approval_id\":\"%s\"}".formatted(approved),
                admin))
        .andExpect(status().isOk());
    JsonNode now = read(id);
    assertThat(now.path("version").asInt()).isEqualTo(2);
    assertThat(now.path("field_values").path("ch_lines").get(0).path("cl.text").asString())
        .isEqualTo("고친 줄");
    assertThat(now.path("field_values").path("ch_lines").get(0).path("line_id").asInt())
        .isEqualTo(lineId);
  }

  @Test
  void 문서_양식_정의만으로_묶어_그린다() throws Exception {
    create(charter("가 헌장", ""));
    String id = create(charter("나 헌장", "")).path("id").asString();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                "{\"base_version\":1,\"field_values\":{\"ch.status\":\"작성\",\"ch.area\":\"%s\",\"ch.note\":\"메모\"}}"
                    .formatted(area),
                admin))
        .andExpect(status().isOk());
    JsonNode document =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/documents/헌장 목록").cookie(admin))
                .andExpect(status().isOk()));
    assertThat(document.path("form_name").asString()).isEqualTo("헌장 목록");
    assertThat(document.path("review_copy").asBoolean()).isTrue();
    assertThat(document.path("summary").path("헌장 수").asInt()).isEqualTo(2);
    assertThat(document.path("summary").path("승인된 헌장 수").asInt()).isZero();
    JsonNode section = document.path("sections").get(0);
    assertThat(section.path("title").asString()).startsWith("[후보] ").endsWith("(2)");
    JsonNode rows = section.path("rows");
    assertThat(rows.get(0).path("cells").path("no").asString()).isEqualTo("CH-001");
    assertThat(rows.get(0).path("empty_reasons").path("ch.note").asString()).isEqualTo("적지 않음");
    assertThat(rows.get(1).path("cells").path("ch.note").asString()).isEqualTo("메모");
    assertThat(rows.get(1).path("sources").path("ch.note").get(0).path("kind").asString())
        .isEqualTo(KIND);
    // 모르는 양식은 없는 것으로
    mvc.perform(get("/api/v1/projects/" + project + "/documents/없는 양식").cookie(admin))
        .andExpect(status().isNotFound());
  }

  private ResultActions batch(String mode, String items) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records:batch",
            "{\"mode\":\"%s\",\"items\":[%s]}".formatted(mode, items),
            admin));
  }

  private String batchCreate(String key, UUID id, String title, String extra) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"헌장","title":"%s",
     "field_values":{"ch.status":"작성","ch.area":"%s"%s}}
    """
        .formatted(key, id, title, area, extra);
  }

  @Test
  void 여러_기록을_한_처리로_쓴다() throws Exception {
    UUID first = Ids.next();
    UUID second = Ids.next();
    // 전부 아니면 없음 — 둘째 건의 칸이 틀리면 건의 순번 · 칸 경로로 답하고 아무것도 남기지 않는다
    batch(
            "전부 아니면 없음",
            batchCreate("a", first, "하나", "")
                + ","
                + batchCreate("b", second, "둘", ",\"ch.status\":\"없는 값\"")
                    .replace("\"ch.status\":\"작성\",", ""))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/items/1/field_values/ch.status"));
    assertThat(count("select count(*) from mlaa.record where kind = '헌장'")).isZero();

    // 가리킴이 풀리는 차례 — 첫 건이 둘째 건의 새 기록을 가리키면 둘째 건을 먼저 넣는다
    JsonNode saved =
        flows.body(
            batch(
                    "전부 아니면 없음",
                    batchCreate("a", first, "하나", ",\"ch.peer\":\"" + second + "\"")
                        + ","
                        + batchCreate("b", second, "둘", ""))
                .andExpect(status().isCreated()));
    assertThat(saved.path("results").get(0).path("client_key").asString()).isEqualTo("a");
    assertThat(saved.path("results").get(0).path("status").asString()).isEqualTo("저장됨");
    assertThat(read(second.toString()).path("no").asString()).isEqualTo("CH-001");
    assertThat(read(first.toString()).path("no").asString()).isEqualTo("CH-002");

    // 서로 가리키는 새 기록 묶음도 하나가 실패하면 전부 되돌린다 — 가리키는 쪽이 먼저 들어간 뒤 실패해도 남지 않는다
    UUID third = Ids.next();
    UUID fourth = Ids.next();
    batch(
            "전부 아니면 없음",
            batchCreate("c", third, "셋", "")
                + ","
                + batchCreate(
                    "d",
                    fourth,
                    "넷",
                    ",\"ch.peer\":\"" + third + "\",\"ch.note\":\"" + "가".repeat(201) + "\""))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/items/1/field_values/ch.note"));
    assertThat(count("select count(*) from mlaa.record where kind = '헌장'")).isEqualTo(2);

    // 지금 릴리스는 「되는 것만」을 받지 않는다 — 모드 칸 경로로 422, 아무것도 남지 않는다
    batch(
            "되는 것만",
            """
            {"op":"고치기","client_key":"x","record_id":"%s","base_version":1,"title":"하나 고침",
             "field_values":{"ch.status":"작성","ch.area":"%s"}}
            """
                .formatted(first, area))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/mode"));
    assertThat(read(first.toString()).path("version").asInt()).isEqualTo(1);

    // 승인본을 고치는 건이 섞이면 그 건들을 모두 짚어 요청 전부를 거부한다 — 다른 건도 저장되지 않는다
    approval("기록(종류 무관)", first.toString(), 1, "");
    approval("기록(종류 무관)", second.toString(), 1, "");
    batch(
            "전부 아니면 없음",
            batchCreate("n", Ids.next(), "새 건", "")
                + ","
                + """
                {"op":"고치기","client_key":"x","record_id":"%s","base_version":1,"title":"하나 고침",
                 "field_values":{"ch.status":"작성","ch.area":"%s"}},
                {"op":"고치기","client_key":"y","record_id":"%s","base_version":1,"title":"둘 고침",
                 "field_values":{"ch.status":"작성","ch.area":"%s"}}
                """
                    .formatted(first, area, second, area))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors.length()").value(2))
        .andExpect(jsonPath("$.errors[0].field").value("/items/1/record_id"))
        .andExpect(jsonPath("$.errors[1].field").value("/items/2/record_id"));
    assertThat(count("select count(*) from mlaa.record where kind = '헌장'")).isEqualTo(2);
    assertThat(read(first.toString()).path("version").asInt()).isEqualTo(1);

    // 한 요청 최대 500건 — 넘으면 받지 않는다
    String many =
        String.join(
            ",",
            java.util.Collections.nCopies(
                501, "{\"op\":\"만들기\",\"client_key\":\"k\",\"kind\":\"헌장\",\"field_values\":{}}"));
    batch("전부 아니면 없음", many).andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.record where kind = '헌장'")).isEqualTo(2);
  }
}
