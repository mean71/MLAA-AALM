package dev.mlaa.foundation.records;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 요구 한 건을 쓰고 고친다 — 종류 정의로 검증, 고치면 새 버전, 수용 기준 줄의 줄 ID, 본 버전이 다르면 충돌. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RecordEngineIntegrationTests {

  private static final String LINE =
      """
      {%s"aci.text":"%s","aci.line_no":"%s","aci.line_kind":"수용 기준","aci.release":1,
       "aci.moscow":"필수","aci.cleanup":"정리됨","verify_methods":["시험"]}
      """;

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private String project;
  private String area;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"요구 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    area = flows.functionArea(admin, project);
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private static String newLine(String key, String text, String lineNo) {
    return LINE.formatted("\"client_line_key\":\"" + key + "\",", text, lineNo);
  }

  private static String keptLine(int lineId, String text, String lineNo) {
    return LINE.formatted("\"line_id\":" + lineId + ",", text, lineNo);
  }

  private String body(String title, String lines) {
    return """
    {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보","req.group":"%s",
     "req.order":1,"aci_lines":[%s]}}
    """
        .formatted(title, area, lines);
  }

  private String update(int baseVersion, String title, String lines) {
    return """
    {"base_version":%d,"title":"%s","field_values":{"req.driver":false,"req.class":"기능","req.status":"후보","req.group":"%s",
     "req.order":1,"aci_lines":[%s]}}
    """
        .formatted(baseVersion, title, area, lines);
  }

  private String records() {
    return "/api/v1/projects/" + project + "/records";
  }

  private JsonNode created() throws Exception {
    return flows.body(
        mvc.perform(
                flows.write(
                    records(),
                    body(
                        "패스키로 로그인한다",
                        newLine("k1", "등록한 패스키로 로그인된다", "4-1")
                            + ","
                            + newLine("k2", "실패는 한 모양으로 답한다", "4-2")),
                    admin))
            .andExpect(status().isCreated()));
  }

  @Test
  void 요구_조건과_줄_포함을_쪽_나누기_전에_적용한다() throws Exception {
    created();
    mvc.perform(
            flows.write(
                records(),
                body("보류 품질 요구", newLine("k", "분석한다", "1"))
                    .replace("기능\"", "비기능\"")
                    .replace("후보", "보류")
                    .replace("\"aci.release\":1", "\"aci.release\":2"),
                admin))
        .andExpect(status().isCreated());
    mvc.perform(flows.write(records(), body("폐기 요구", "").replace("후보", "폐기"), admin))
        .andExpect(status().isCreated());
    String url = "/api/v1/projects/" + project + "/requirements";
    mvc.perform(
            get(url)
                .cookie(admin)
                .param("class", "비기능")
                .param("release", "2")
                .param("moscow", "필수")
                .param("state", "초안")
                .param("q", "분석")
                .param("include", "lines")
                .param("sort", "-title,no")
                .param("size", "25"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].title").value("보류 품질 요구"))
        .andExpect(jsonPath("$.items[0].field_values.aci_lines.length()").value(1));
    mvc.perform(get(url).cookie(admin)).andExpect(jsonPath("$.total").value(2));
    mvc.perform(get(url).cookie(admin).param("include_discarded", "true"))
        .andExpect(jsonPath("$.total").value(3));
    mvc.perform(get(url).cookie(admin).param("state", "폐기"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].state").value("폐기"));
    mvc.perform(get(url).cookie(admin).param("page", "2").param("size", "25"))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items.length()").value(0));
    mvc.perform(get(url).cookie(flows.workSession(owner, "hidden@example.test", Seeds.MEMBER_ROLE)))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"))
        .andExpect(jsonPath("$.code").doesNotExist());
    for (String bad : new String[] {"unknown", "title desc;select"}) {
      mvc.perform(get(url).cookie(admin).param("sort", bad))
          .andExpect(status().isUnprocessableContent())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
          .andExpect(jsonPath("$.code").doesNotExist());
    }
    mvc.perform(get(url).cookie(admin).param("q", "%")).andExpect(jsonPath("$.total").value(0));
  }

  @Test
  void 쓰기_감사는_인증에서_정한_주체와_앞뒤_판과_판정_근거를_남기고_요청_값으로_바꾸지_못한다() throws Exception {
    String id = created().path("id").asString();
    // 주체 종류 · 출처 · 연결을 머리글과 쿼리로 바꾸려 해도 서버가 인증에서 정한 값만 쓴다
    mvc.perform(
            flows
                .put("/api/v1/records/" + id, update(1, "고친 제목", ""), admin)
                .header("X-Principal-Kind", "PROJECT_CONNECTION")
                .header("X-Origin", "MCP")
                .param("principal_kind", "PROJECT_CONNECTION")
                .param("conn_id", "00000000-0000-7000-8000-000000000009"))
        .andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log a where a.target_id = '"
                    + id
                    + "' and a.decision = '허용' and a.from_ver = 1 and a.to_ver = 2"
                    + " and a.origin = '웹' and a.conn_id is null and a.acc_id is not null"
                    + " and a.basis like '주체=사람 세션;할당=%;역할판=%'"
                    + " and a.src_ver = (select o.auth_ver from mlaa.organization o where o.id = a.org_id)"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + id
                    + "' and decision = '허용' and from_ver is null and to_ver = 1"))
        .isEqualTo(1);
  }

  @Test
  void 버전_충돌과_보기_거부는_대상을_남기고_업무_변경은_하지_않는다() throws Exception {
    String id = created().path("id").asString();
    mvc.perform(flows.put("/api/v1/records/" + id, update(2, "낡은 본 판", ""), admin))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"))
        .andExpect(jsonPath("$.code").doesNotExist());
    Cookie hidden = flows.workSession(owner, "audit-hidden@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/records/" + id).cookie(hidden)).andExpect(status().isNotFound());
    assertThat(count("select count(*) from mlaa.record_version where rec_id = '" + id + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + id
                    + "' and decision = '버전 불일치' and reason = '버전 불일치'"
                    // 확인된 지금 판을 남기고 새 판은 없다
                    + " and from_ver = 1 and to_ver is null and origin = '웹'"
                    + " and basis like '주체=사람 세션;할당=%;역할판=%'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + id
                    + "' and decision = '거부' and reason = '볼_권한_없음'"))
        .isEqualTo(1);
  }

  @Test
  void 칸별_오류는_원천_키와_배열_위치를_가리킨다() throws Exception {
    mvc.perform(flows.write(records(), body("잘못된 분류", "").replace("기능", "분류 아님"), admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.code").doesNotExist())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/req.class"));
    mvc.perform(
            flows.write(
                records(), body("잘못된 줄", newLine("k", "기준", "1").replace("필수", "등급 아님")), admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/aci_lines/0/aci.moscow"));
  }

  @Test
  void 번호를_사람_순서로_정렬하고_공백_조건을_센다() throws Exception {
    String ten =
        flows
            .body(
                mvc.perform(flows.write(records(), body("가", newLine("k", "줄", "1")), admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String two =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            records(),
                            body("나", newLine("k", "줄", "1").replace("[\"시험\"]", "[]")),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    Seeds.run(
        postgres,
        "update mlaa.record set no = 'REQ-10' where id = '"
            + ten
            + "';"
            + "update mlaa.record set no = 'REQ-2' where id = '"
            + two
            + "'");
    String url = "/api/v1/projects/" + project + "/requirements";
    mvc.perform(get(url).cookie(admin).param("sort", "no"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].no").value("REQ-2"))
        .andExpect(jsonPath("$.items[1].no").value("REQ-10"))
        .andExpect(jsonPath("$.gaps['검증 방법 없음']").value(1));
    mvc.perform(get(url).cookie(admin).param("sort", "-no"))
        .andExpect(jsonPath("$.items[0].no").value("REQ-10"));
    mvc.perform(get(url).cookie(admin).param("only", "검증 방법 없음"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(two));
    // 기능 영역 조건은 지금 버전이 그 영역에 든 요구만 남긴다(둘 다 같은 영역)
    mvc.perform(get(url).cookie(admin).param("area_id", area))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(2));
  }

  @Test
  void 요구를_만들면_번호와_첫_버전과_줄_ID가_생긴다() throws Exception {
    JsonNode saved = created();
    String id = saved.path("id").asString();

    assertThat(saved.path("version").asInt()).isEqualTo(1);
    assertThat(saved.path("line_keys").size()).isEqualTo(2);
    assertThat(saved.path("line_keys").get(0).path("client_line_key").asString()).isEqualTo("k1");
    assertThat(saved.path("line_keys").get(0).path("line_id").asInt()).isEqualTo(1);
    assertThat(saved.path("line_keys").get(1).path("line_id").asInt()).isEqualTo(2);
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.no").value("REQ-0001"))
        .andExpect(jsonPath("$.kind").value("요구"))
        .andExpect(jsonPath("$.title").value("패스키로 로그인한다"))
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.state").value("초안"))
        .andExpect(jsonPath("$.field_values['req.class']").value("기능"))
        .andExpect(jsonPath("$.field_values.aci_lines.length()").value(2))
        .andExpect(jsonPath("$.field_values.aci_lines[0].line_id").value(1))
        .andExpect(jsonPath("$.field_values.aci_lines[0]['aci.line_no']").value("4-1"))
        .andExpect(jsonPath("$.field_values.aci_lines[0].verify_methods[0]").value("시험"));
    mvc.perform(get("/api/v1/projects/" + project + "/requirements").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].aci_line_count").value(2))
        .andExpect(jsonPath("$.gaps['검증 방법 없음']").value(0))
        .andExpect(jsonPath("$.gaps['시험 케이스 없음']").value(1))
        .andExpect(jsonPath("$.items[0].line_counts.aci_lines").value(2))
        .andExpect(jsonPath("$.items[0].field_values.aci_lines").doesNotExist());
    // 값 묶음에는 줄이 들어가지 않는다(줄은 줄 표에), 쓰기마다 감사 한 줄
    assertThat(
            count(
                "select count(*) from mlaa.record_version where rec_id = '%s' and not (field_values ? 'aci_lines')"
                    .formatted(id)))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-REQ' and target_id = '"
                    + id
                    + "'"))
        .isEqualTo(1);
  }

  /** 번호 없이 보내는 새 줄 — 번호는 서버가 매긴다 */
  private static String unnumbered(String key, String text) {
    return newLine(key, text, "").replace("\"aci.line_no\":\"\",", "");
  }

  private JsonNode lines(String id) throws Exception {
    return flows
        .body(mvc.perform(get("/api/v1/records/" + id).cookie(admin)).andExpect(status().isOk()))
        .path("field_values")
        .path("aci_lines");
  }

  private static JsonNode lineOf(JsonNode lines, String text) {
    for (JsonNode line : lines) {
      if (line.path("aci.text").asString().equals(text)) {
        return line;
      }
    }
    throw new AssertionError("줄이 없다 — " + text);
  }

  @Test
  void 번호_없이_온_새_줄은_서버가_매기고_걷어낸_줄의_번호를_다시_쓰지_않는다() throws Exception {
    String title = "번호를 서버가 매긴다";
    String id =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            records(),
                            body(
                                title,
                                unnumbered("a", "첫 줄")
                                    + ","
                                    + unnumbered("b", "둘째 줄")
                                    + ","
                                    + unnumbered("c", "셋째 줄")),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    JsonNode first = lines(id);
    assertThat(lineOf(first, "첫 줄").path("aci.line_no").asString()).isEqualTo("1");
    assertThat(lineOf(first, "둘째 줄").path("aci.line_no").asString()).isEqualTo("2");
    assertThat(lineOf(first, "셋째 줄").path("aci.line_no").asString()).isEqualTo("3");
    int one = lineOf(first, "첫 줄").path("line_id").asInt();
    int two = lineOf(first, "둘째 줄").path("line_id").asInt();
    int three = lineOf(first, "셋째 줄").path("line_id").asInt();

    // 끝 줄을 뺀 새 버전
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                update(1, title, keptLine(one, "첫 줄", "1") + "," + keptLine(two, "둘째 줄", "2")),
                admin))
        .andExpect(status().isOk());
    // 줄을 더하면 뺀 번호 3이 아니라 4 — 줄 ID도 뺀 줄의 것과 다르다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                update(
                    2,
                    title,
                    keptLine(one, "첫 줄", "1")
                        + ","
                        + keptLine(two, "둘째 줄", "2")
                        + ","
                        + unnumbered("d", "넷째 줄")),
                admin))
        .andExpect(status().isOk());
    JsonNode third = lines(id);
    assertThat(lineOf(third, "넷째 줄").path("aci.line_no").asString()).isEqualTo("4");
    int four = lineOf(third, "넷째 줄").path("line_id").asInt();
    assertThat(four).isNotEqualTo(three);

    // 가운데 줄을 빼고 더해도 빈 번호 2를 메우지 않는다. 숫자가 아닌 번호가 섞여도 셈은 숫자 번호로만 한다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                update(
                    3,
                    title,
                    keptLine(one, "첫 줄", "1")
                        + ","
                        + keptLine(four, "넷째 줄", "4")
                        + ","
                        + newLine("e", "가져온 줄", "가-1")
                        + ","
                        + unnumbered("f", "다섯째 줄")
                        + ","
                        + unnumbered("g", "여섯째 줄")),
                admin))
        .andExpect(status().isOk());
    JsonNode fourth = lines(id);
    assertThat(lineOf(fourth, "가져온 줄").path("aci.line_no").asString()).isEqualTo("가-1");
    assertThat(lineOf(fourth, "다섯째 줄").path("aci.line_no").asString()).isEqualTo("5");
    assertThat(lineOf(fourth, "여섯째 줄").path("aci.line_no").asString()).isEqualTo("6");

    // 새 줄이 걷어낸 줄의 번호를 실어 오면 받지 않는다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                update(4, title, keptLine(one, "첫 줄", "1") + "," + newLine("h", "다시 쓰려는 줄", "3")),
                admin))
        .andExpect(status().isUnprocessableContent());
    // 이미 있는 줄은 번호가 꼭 있어야 한다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                update(4, title, keptLine(one, "첫 줄", "").replace("\"aci.line_no\":\"\",", "")),
                admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.version").value(4));
  }

  @Test
  void 고치면_새_버전이_되고_줄_ID는_그대로이며_지운_ID는_다른_줄에_다시_쓰이지_않는다() throws Exception {
    String id = created().path("id").asString();

    // 첫 줄의 표시 번호를 바꾸고, 둘째 줄을 빼고, 새 줄을 넣는다
    JsonNode second =
        flows.body(
            mvc.perform(
                    flows.put(
                        "/api/v1/records/" + id,
                        update(
                            1,
                            "패스키로 로그인한다",
                            keptLine(1, "등록한 패스키로 로그인된다", "4-1-a")
                                + ","
                                + newLine("k3", "세션은 쿠키로만 나간다", "4-1-b")),
                        admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2)));
    assertThat(second.path("line_keys").get(0).path("line_id").asInt()).isEqualTo(3);
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.field_values.aci_lines.length()").value(2))
        .andExpect(
            jsonPath("$.field_values.aci_lines[?(@.line_id == 1)]['aci.line_no']").value("4-1-a"));
    // 첫 버전은 그대로 남아 있다
    assertThat(
            count(
                "select count(*) from mlaa.acceptance_criterion where rec_id = '"
                    + id
                    + "' and ver = 1"))
        .isEqualTo(2);

    // 뺐던 줄(2)은 같은 ID로 되살릴 수 있고, 한 번도 없던 번호는 받지 않는다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                update(2, "패스키로 로그인한다", keptLine(9, "없는 줄", "4-9")),
                admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                update(
                    2,
                    "패스키로 로그인한다",
                    keptLine(1, "등록한 패스키로 로그인된다", "4-1-a")
                        + ","
                        + keptLine(2, "실패는 한 모양으로 답한다", "4-2")
                        + ","
                        + newLine("k4", "또 새 줄", "4-3")),
                admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.line_keys[0].line_id").value(4));
    mvc.perform(get("/api/v1/records/" + id + "/versions").cookie(admin))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items[0].ver").value(3))
        .andExpect(jsonPath("$.items[0].approved").value(false));
  }

  @Test
  void 본_버전이_지금_버전과_다르면_저장하지_않는다() throws Exception {
    String id = created().path("id").asString();
    mvc.perform(flows.put("/api/v1/records/" + id, update(1, "먼저 고침", ""), admin))
        .andExpect(status().isOk());

    mvc.perform(flows.put("/api/v1/records/" + id, update(1, "늦게 고침", ""), admin))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"));

    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.title").value("먼저 고침"))
        .andExpect(jsonPath("$.version").value(2));
  }

  @Test
  void 종류_정의에_맞지_않는_값은_저장하지_않는다() throws Exception {
    String ok = body("제목", "");
    String[] bad = {
      ok.replace("\"req.class\":\"기능\"", "\"req.class\":\"아무거나\""),
      ok.replace("\"req.order\":1", "\"req.order\":\"하나\""),
      ok.replace("\"req.group\":\"" + area + "\",", ""),
      ok.replace(area, "로그인"),
      ok.replace(area, "00000000-0000-7000-8000-00000000abcd"),
      ok.replace("\"req.order\":1", "\"req.order\":1,\"req.unknown\":\"x\""),
      ok.replace("\"title\":\"제목\",", ""),
      body("제목", newLine("a", "첫 줄", "4-1") + "," + newLine("b", "겹친 번호", "4-1")),
      body("제목", LINE.formatted("\"line_id\":1,\"client_line_key\":\"a\",", "둘 다", "4-1")),
      body("제목", newLine("a", "첫 줄", "4-1").replace("\"필수\"", "\"아주 중요\"")),
      ok.replace("\"kind\":\"요구\"", "\"kind\":\"결정\"")
    };

    for (String body : bad) {
      mvc.perform(flows.write(records(), body, admin)).andExpect(status().isUnprocessableContent());
    }

    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isZero();
    // 번호도 쓰이지 않았다 — 다음 요구가 첫 번호를 받는다
    mvc.perform(flows.write(records(), ok, admin)).andExpect(status().isCreated());
    assertThat(count("select count(*) from mlaa.record where no = 'REQ-0001'")).isEqualTo(1);
  }

  @Test
  void 화면이_정한_새_기록_ID는_맞는_꼴일_때만_받고_겹치면_거부한다() throws Exception {
    long millis = System.currentTimeMillis();
    UUID v7 = new UUID((millis << 16) | 0x7000L | 0x123L, 0x8000000000000000L | 0x1234L);
    String withId = body("ID를 정한 요구", "").replace("{\"kind\"", "{\"id\":\"" + v7 + "\",\"kind\"");

    mvc.perform(flows.write(records(), withId, admin))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(v7.toString()));
    mvc.perform(flows.write(records(), withId, admin))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/id_unavailable"));
    mvc.perform(
            flows.write(
                records(),
                body("꼴이 다른 ID", "")
                    .replace("{\"kind\"", "{\"id\":\"" + UUID.randomUUID() + "\",\"kind\""),
                admin))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.record where kind = '요구'")).isEqualTo(1);
  }

  @Test
  void 프로젝트의_역할이_없으면_기록은_없는_것으로_보이고_쓰지도_못한다() throws Exception {
    String id = created().path("id").asString();
    Cookie outsider = flows.workSession(owner, "outsider@example.test", Seeds.MEMBER_ROLE);
    Cookie other = flows.ownerSession("other@example.test", "다른 조직");

    for (Cookie session : new Cookie[] {outsider, other}) {
      mvc.perform(get("/api/v1/records/" + id).cookie(session)).andExpect(status().isNotFound());
      mvc.perform(get(records()).cookie(session)).andExpect(status().isNotFound());
      mvc.perform(flows.write(records(), body("남의 프로젝트에", ""), session))
          .andExpect(status().isNotFound());
      mvc.perform(flows.put("/api/v1/records/" + id, update(1, "남의 기록을", ""), session))
          .andExpect(status().isNotFound());
    }

    // 공통 기능 영역 · 기능 영역 한 건과 요구 한 건 — 남의 쓰기는 하나도 들어가지 않았다
    assertThat(count("select count(*) from mlaa.record_version")).isEqualTo(3);
  }

  @Test
  void 목록은_청할_때만_줄을_싣고_고치기는_보낸_칸만_바꾼다() throws Exception {
    String id =
        flows
            .body(
                mvc.perform(
                        flows.write(records(), body("패스키로 로그인", newLine("a", "첫 줄", "4-1")), admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    mvc.perform(get(records()).param("kind", "요구").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].line_counts.aci_lines").value(1))
        .andExpect(jsonPath("$.items[0].field_values.aci_lines").doesNotExist());
    mvc.perform(get(records()).param("kind", "요구").param("include", "lines").cookie(admin))
        .andExpect(jsonPath("$.items[0].field_values.aci_lines.length()").value(1));
    // 기능 영역은 기록 종류 하나다 — 줄 배열이 없는 종류는 줄 수를 싣지 않는다(첫째는 프로젝트가 만든 공통 영역)
    mvc.perform(get(records()).param("kind", "요구사항 문서").cookie(admin))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[1].id").value(area))
        .andExpect(jsonPath("$.items[1].no").value("RG-0002"))
        .andExpect(jsonPath("$.items[1].line_counts.aci_lines").doesNotExist());

    // 제목만 보내면 값 묶음과 줄은 그대로, 값 묶음만 보내면 제목은 그대로
    mvc.perform(
            flows.put("/api/v1/records/" + id, "{\"base_version\":1,\"title\":\"제목만 고침\"}", admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.title").value("제목만 고침"))
        .andExpect(jsonPath("$.field_values['req.order']").value(1))
        .andExpect(jsonPath("$.field_values.aci_lines[0].line_id").value(1));
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":2,"field_values":{"req.driver":false,"req.class":"비기능","req.status":"후보","req.group":"%s",
                 "req.order":3}}
                """
                    .formatted(area),
                admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.title").value("제목만 고침"))
        .andExpect(jsonPath("$.field_values['req.class']").value("비기능"))
        .andExpect(jsonPath("$.field_values.aci_lines.length()").value(0));
    // 요구는 기능 영역이 아닌 기록을 묶음으로 가리키지 못한다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":3,"field_values":{"req.driver":false,"req.class":"기능","req.status":"후보","req.group":"%s",
                 "req.order":3}}
                """
                    .formatted(id),
                admin))
        .andExpect(status().isUnprocessableContent());
  }

  private String createRequirement(String title) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(records(), body(title, newLine("k", title + " 줄", "1-1")), admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  @Test
  void 기록_버전_프로젝트_목록의_찾기_정렬_쪽은_서버가_처리하고_받지_않는_조건은_거부한다() throws Exception {
    createRequirement("다 요구");
    String ga = createRequirement("가 요구");
    createRequirement("나 요구");

    // 기록 목록 — 찾기 · 정렬 · 쪽
    mvc.perform(get(records()).param("kind", "요구").param("sort", "title").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items[0].title").value("가 요구"))
        .andExpect(jsonPath("$.items[2].title").value("다 요구"));
    mvc.perform(get(records()).param("kind", "요구").param("sort", "-no").cookie(admin))
        .andExpect(jsonPath("$.items[0].title").value("나 요구"));
    mvc.perform(get(records()).param("q", "나 요구").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].title").value("나 요구"));
    mvc.perform(
            get(records()).param("kind", "요구").param("page", "2").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items").isEmpty());
    // 계약에는 있으나 아직 거르지 않는 조건 · 받지 않는 정렬은 거부한다
    mvc.perform(get(records()).param("archived", "true").cookie(admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.errors[0].field").value("/archived"));
    mvc.perform(get(records()).param("release", "1").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(records()).param("sort", "field_values").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(records()).param("filter", "kind:eq:요구").cookie(admin))
        .andExpect(status().isUnprocessableContent());

    // 버전 목록 — 쪽 · 정렬 · 경로와 다른 기록 조건
    mvc.perform(
            flows.put(
                "/api/v1/records/" + ga, update(1, "가 요구 둘", newLine("k2", "둘째 줄", "1-2")), admin))
        .andExpect(status().isOk());
    mvc.perform(
            flows.put(
                "/api/v1/records/" + ga, update(2, "가 요구 셋", newLine("k3", "셋째 줄", "1-3")), admin))
        .andExpect(status().isOk());
    String versions = "/api/v1/records/" + ga + "/versions";
    mvc.perform(get(versions).cookie(admin))
        .andExpect(responseSchema("/api/v1/records/{record_id}/versions"))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items[0].ver").value(3));
    mvc.perform(get(versions).param("sort", "ver").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.items[0].ver").value(1))
        .andExpect(jsonPath("$.size").value(25));
    mvc.perform(get(versions).param("q", "셋").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].ver").value(3));
    mvc.perform(get(versions).param("page", "2").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get(versions).param("rec_id", project).cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(versions).param("group", "origin").cookie(admin))
        .andExpect(status().isUnprocessableContent());

    // 프로젝트 목록 — 찾기 · 정렬 · 쪽
    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"나중 프로젝트\"}", admin))
        .andExpect(status().isCreated());
    mvc.perform(get("/api/v1/projects").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/projects"))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[0].name").value("나중 프로젝트"));
    mvc.perform(get("/api/v1/projects").param("sort", "-name").cookie(admin))
        .andExpect(jsonPath("$.items[0].name").value("요구 프로젝트"));
    mvc.perform(get("/api/v1/projects").param("q", "요구").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(project));
    mvc.perform(get("/api/v1/projects").param("page", "2").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get("/api/v1/projects").param("sort", "created").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    // 프로젝트 역할이 없는 같은 조직 사람에게는 목록 · 건수에 보이지 않는다
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/projects").cookie(member))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(0))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get(records()).cookie(member)).andExpect(status().isNotFound());
    mvc.perform(get(versions).cookie(member)).andExpect(status().isNotFound());
  }

  @Test
  void 설명은_생략하면_그대로_null이면_비우고_과거_판을_읽고_두_판을_비교한다() throws Exception {
    JsonNode saved = created();
    String id = saved.path("id").asString();
    int first = saved.path("line_keys").get(0).path("line_id").asInt();
    int second = saved.path("line_keys").get(1).path("line_id").asInt();
    String url = "/api/v1/records/" + id;
    mvc.perform(get(url).cookie(admin)).andExpect(jsonPath("$.description").doesNotExist());

    // 2판: 설명을 넣고, 첫 줄의 글과 줄 번호를 고친다(줄은 줄 번호 차례라 두 줄의 차례가 바뀐다)
    mvc.perform(
            flows.put(
                url,
                update(
                        1,
                        "패스키로 로그인한다",
                        keptLine(second, "실패는 한 모양으로 답한다", "4-2")
                            + ","
                            + keptLine(first, "등록한 패스키로 바로 로그인된다", "4-3"))
                    .replaceFirst("\\{", "{\"description\":\"로그인 설명\","),
                admin))
        .andExpect(status().isOk());
    // 3판: 설명을 생략하면 앞 판 그대로
    mvc.perform(flows.put(url, "{\"base_version\":2,\"title\":\"패스키 로그인\"}", admin))
        .andExpect(status().isOk());
    mvc.perform(get(url).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.description").value("로그인 설명"));
    // 4판: null이면 비운다. Git 링크는 웹 주소만
    mvc.perform(flows.put(url, "{\"base_version\":3,\"git_link\":\"ftp://example.test/x\"}", admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/git_link"));
    mvc.perform(
            flows.put(
                url,
                "{\"base_version\":3,\"description\":null,\"git_link\":\"https://example.test/pr/1\"}",
                admin))
        .andExpect(status().isOk());
    mvc.perform(get(url).cookie(admin))
        .andExpect(jsonPath("$.version").value(4))
        .andExpect(jsonPath("$.description").doesNotExist())
        .andExpect(jsonPath("$.git_link").value("https://example.test/pr/1"));

    // 과거 판: 그 판의 값 그대로, 없는 판은 404
    mvc.perform(get(url).param("version", "2").cookie(admin))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.title").value("패스키로 로그인한다"))
        .andExpect(jsonPath("$.description").value("로그인 설명"))
        .andExpect(jsonPath("$.field_values.aci_lines[0].line_id").value(second));
    mvc.perform(get(url).param("version", "9").cookie(admin)).andExpect(status().isNotFound());

    // 비교 1 → 2: 설명 더함, 두 줄 옮김, 첫 줄의 글 고침
    String compare = url + "/versions/compare";
    mvc.perform(get(compare).param("from_version", "1").param("to_version", "2").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/records/{record_id}/versions/compare"))
        .andExpect(jsonPath("$.from_version").value(1))
        .andExpect(jsonPath("$.to_version").value(2))
        .andExpect(jsonPath("$.changes[?(@.path.field == 'description')].kind").value("더함"))
        .andExpect(jsonPath("$.changes[?(@.kind == '옮김')].path.line_id").isArray())
        .andExpect(jsonPath("$.changes[?(@.kind == '옮김')]", org.hamcrest.Matchers.hasSize(2)))
        .andExpect(jsonPath("$.changes[?(@.path.field == 'aci.text')].path.line_id").value(first))
        .andExpect(
            jsonPath("$.changes[?(@.path.field == 'aci.text')].new").value("등록한 패스키로 바로 로그인된다"))
        .andExpect(jsonPath("$.changes[?(@.path.field == 'title')]").isEmpty());
    // 비교 2 → 4: 설명 지움 · 제목 고침 · Git 링크 더함, 줄은 그대로
    mvc.perform(get(compare).param("from_version", "2").param("to_version", "4").cookie(admin))
        .andExpect(jsonPath("$.changes[?(@.path.field == 'description')].kind").value("지움"))
        .andExpect(jsonPath("$.changes[?(@.path.field == 'title')].kind").value("고침"))
        .andExpect(jsonPath("$.changes[?(@.path.field == 'git_link')].kind").value("더함"))
        .andExpect(jsonPath("$.changes[?(@.path.array == 'aci_lines')]").isEmpty());
    mvc.perform(get(compare).param("from_version", "1").param("to_version", "9").cookie(admin))
        .andExpect(status().isNotFound());
  }

  @Test
  void 만들_때_설명을_넣으면_첫_판에_남는다() throws Exception {
    String id =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            records(),
                            body("설명 있는 요구", "").replaceFirst("\\{", "{\"description\":\"처음 설명\","),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.description").value("처음 설명"));
  }
}
