package dev.mlaa.foundation.records;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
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

/**
 * 이 판으로 되돌리기 — 지난 버전의 내용으로 새 버전을 쌓는다. 사이 버전은 그대로이고 감사에 되돌린 버전이 남는다. 충돌 · 승인본 · 휴지통 · 폐기 · 없는 버전 ·
 * 같은 내용 · 지금은 받지 않는 옛 값은 저장하지 않는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RecordRevertIntegrationTests {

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
  private ClientPlatform ownerDevice;
  private Cookie admin;
  private Cookie viewer;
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
    ownerDevice = flows.lastDevice();
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"되돌리기 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, viewer, Seeds.VIEWER_ROLE, project);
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

  private String values(String group, String lines) {
    return """
    "field_values":{"req.driver":false,"req.class":"기능","req.status":"후보","req.group":"%s",
     "req.order":1,"aci_lines":[%s]}
    """
        .formatted(group, lines);
  }

  private JsonNode create(String title, String group, String lines) throws Exception {
    return flows.body(
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/records",
                    "{\"kind\":\"요구\",\"title\":\"%s\",%s}".formatted(title, values(group, lines)),
                    admin))
            .andExpect(status().isCreated()));
  }

  private JsonNode created() throws Exception {
    return create(
        "패스키로 로그인한다",
        area,
        newLine("k1", "등록한 패스키로 로그인된다", "4-1") + "," + newLine("k2", "실패는 한 모양으로 답한다", "4-2"));
  }

  private ResultActions update(String id, int base, String rest) throws Exception {
    return mvc.perform(
        flows.put("/api/v1/records/" + id, "{\"base_version\":%d,%s}".formatted(base, rest), admin));
  }

  private ResultActions revert(String id, int base, int to, Cookie session) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/records/" + id + "/revert",
            "{\"base_version\":%d,\"to_version\":%d}".formatted(base, to),
            session));
  }

  private ResultActions move(String id, String what, int base) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/records/" + id + "/" + what, "{\"base_version\":%d}".formatted(base), admin));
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

  private long versions(String id) throws Exception {
    return count("select count(*) from mlaa.record_version where rec_id = '" + id + "'");
  }

  @Test
  void 지난_버전의_내용으로_새_버전을_쌓고_걷어낸_줄이_같은_줄_ID와_번호로_돌아온다() throws Exception {
    JsonNode saved = created();
    String id = saved.path("id").asString();
    int first = saved.path("line_keys").get(0).path("line_id").asInt();
    int second = saved.path("line_keys").get(1).path("line_id").asInt();
    String url = "/api/v1/records/" + id;

    // 2판: 제목 · 설명을 바꾸고, 둘째 줄을 걷어내고 새 줄을 더한다
    JsonNode second2 =
        flows.body(
            update(
                    id,
                    1,
                    "\"title\":\"패스키 로그인\",\"description\":\"고친 설명\","
                        + values(
                            area,
                            keptLine(first, "등록한 패스키로 바로 로그인된다", "4-1")
                                + ","
                                + newLine("k3", "새로 더한 줄", "4-3")))
                .andExpect(status().isOk()));
    int third = second2.path("line_keys").get(0).path("line_id").asInt();

    revert(id, 2, 1, admin)
        .andExpect(status().isOk())
        .andExpect(responseSchema("post", "/api/v1/records/{record_id}/revert", 200))
        .andExpect(jsonPath("$.id").value(id))
        .andExpect(jsonPath("$.version").value(3));

    // 3판 = 1판의 내용. 걷어냈던 줄이 같은 줄 ID · 같은 번호로 돌아오고 2판에서 더한 줄은 빠진다
    mvc.perform(get(url).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.title").value("패스키로 로그인한다"))
        .andExpect(jsonPath("$.description").doesNotExist())
        .andExpect(jsonPath("$.field_values.aci_lines.length()").value(2))
        .andExpect(jsonPath("$.field_values.aci_lines[0].line_id").value(first))
        .andExpect(jsonPath("$.field_values.aci_lines[0]['aci.text']").value("등록한 패스키로 로그인된다"))
        .andExpect(jsonPath("$.field_values.aci_lines[1].line_id").value(second))
        .andExpect(jsonPath("$.field_values.aci_lines[1]['aci.line_no']").value("4-2"));

    // 사이 버전은 그대로 남는다
    assertThat(versions(id)).isEqualTo(3);
    mvc.perform(get(url).param("version", "2").cookie(admin))
        .andExpect(jsonPath("$.title").value("패스키 로그인"))
        .andExpect(jsonPath("$.description").value("고친 설명"))
        .andExpect(jsonPath("$.field_values.aci_lines[1].line_id").value(third));

    // 감사에 어느 버전으로 되돌렸는지 남는다
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + id
                    + "' and decision = '허용' and from_ver = 2 and to_ver = 3"
                    + " and basis like '%처리=되돌림;되돌린 버전=1'"))
        .isEqualTo(1);

    // 되돌린 뒤에 더하는 새 줄은 걷어낸 줄(4-3)의 번호를 다시 쓰지 못한다
    update(
            id,
            3,
            values(
                area,
                keptLine(first, "등록한 패스키로 로그인된다", "4-1")
                    + ","
                    + keptLine(second, "실패는 한 모양으로 답한다", "4-2")
                    + ","
                    + newLine("k4", "또 더한 줄", "4-3")))
        .andExpect(status().isUnprocessableContent());

    // 다시 앞으로도 되돌린다(2판의 내용으로 4판) — 걷어낸 줄이 또 돌아온다
    revert(id, 3, 2, admin).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(4));
    mvc.perform(get(url).cookie(admin))
        .andExpect(jsonPath("$.title").value("패스키 로그인"))
        .andExpect(jsonPath("$.field_values.aci_lines[1].line_id").value(third))
        .andExpect(jsonPath("$.field_values.aci_lines[1]['aci.line_no']").value("4-3"));
  }

  @Test
  void 충돌_없는_버전_지금_버전_같은_내용_권한_없음은_저장하지_않고_거부를_감사에_남긴다() throws Exception {
    String id = created().path("id").asString();
    update(id, 1, "\"title\":\"고친 제목\"").andExpect(status().isOk());
    long denied = count("select count(*) from mlaa.audit_log where decision <> '허용'");

    revert(id, 1, 1, admin)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"));
    revert(id, 2, 9, admin).andExpect(status().isNotFound());
    revert(id, 2, 2, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/to_version"));
    revert(id, 2, 1, viewer).andExpect(status().isForbidden());
    mvc.perform(
            flows.write("/api/v1/records/" + id + "/revert", "{\"base_version\":2}", admin))
        .andExpect(status().isBadRequest());
    assertThat(versions(id)).isEqualTo(2);
    assertThat(count("select count(*) from mlaa.audit_log where decision <> '허용'"))
        .isGreaterThanOrEqualTo(denied + 4);

    // 3판이 1판과 같은 내용이면 1판으로 되돌릴 것이 없다
    update(id, 2, "\"title\":\"패스키로 로그인한다\"").andExpect(status().isOk());
    revert(id, 3, 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.detail").value(containsString("내용이 같습니다")));
    assertThat(versions(id)).isEqualTo(3);
  }

  @Test
  void 휴지통의_기록과_승인본은_되돌리지_않는다() throws Exception {
    String id = created().path("id").asString();
    update(id, 1, "\"title\":\"고친 제목\"").andExpect(status().isOk());

    move(id, "delete", 2).andExpect(status().isOk());
    revert(id, 2, 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.detail").value(containsString("휴지통")));
    move(id, "restore", 2).andExpect(status().isOk());

    approve(id, 2);
    revert(id, 2, 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.detail").value(containsString("변경 요청")));
    assertThat(versions(id)).isEqualTo(2);
  }

  @Test
  void 범위에서_뺀_기록과_뺀_버전으로는_되돌리지_않는다() throws Exception {
    String id = created().path("id").asString();
    String url = "/api/v1/records/" + id;
    int first =
        flows
            .body(mvc.perform(get(url).cookie(admin)))
            .path("field_values")
            .path("aci_lines")
            .get(0)
            .path("line_id")
            .asInt();
    String line = keptLine(first, "등록한 패스키로 로그인된다", "4-1");
    // 2판: 범위에서 뺀 상태(폐기)
    update(id, 1, values(area, line).replace("후보", "폐기")).andExpect(status().isOk());

    revert(id, 2, 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.detail").value(containsString("복원")));

    // 3판: 다시 후보로, 제목을 고침 — 폐기였던 2판으로는 되돌리지 않고 1판으로는 되돌린다
    update(id, 2, "\"title\":\"고친 제목\"," + values(area, line)).andExpect(status().isOk());
    revert(id, 3, 2, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/to_version"));
    revert(id, 3, 1, admin).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(4));
    mvc.perform(get(url).cookie(admin))
        .andExpect(jsonPath("$.title").value("패스키로 로그인한다"))
        .andExpect(jsonPath("$.field_values.aci_lines.length()").value(2));
  }

  @Test
  void 옛_버전이_가리키던_기록이_휴지통에_있으면_거부하고_꺼내면_되돌린다() throws Exception {
    String other = flows.functionArea(admin, project);
    String id = create("영역을 옮길 요구", other, newLine("k1", "첫 줄", "1")).path("id").asString();
    JsonNode one = flows.body(mvc.perform(get("/api/v1/records/" + id).cookie(admin)));
    int line = one.path("field_values").path("aci_lines").get(0).path("line_id").asInt();
    update(id, 1, values(area, keptLine(line, "첫 줄", "1"))).andExpect(status().isOk());

    move(other, "delete", 1).andExpect(status().isOk());
    revert(id, 2, 1, admin).andExpect(status().isUnprocessableContent());
    assertThat(versions(id)).isEqualTo(2);

    move(other, "restore", 1).andExpect(status().isOk());
    revert(id, 2, 1, admin).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(3));
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.field_values['req.group']").value(other));
  }

  @Test
  void 옛_버전의_값이_지금_종류_정의에_맞지_않으면_거부한다() throws Exception {
    String id = created().path("id").asString();
    update(id, 1, "\"title\":\"고친 제목\"").andExpect(status().isOk());
    // 1판의 줄 값을 지금 정의가 받지 않는 값으로 바꿔 둔다(정의가 바뀐 뒤의 옛 버전을 흉내)
    long changed =
        count(
            "with x as (update mlaa.acceptance_criterion set text = '' where rec_id = '"
                + id
                + "' and ver = 1 returning 1) select count(*) from x");
    assertThat(changed).isEqualTo(2);

    revert(id, 2, 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value(containsString("aci.text")));
    assertThat(versions(id)).isEqualTo(2);
  }

  @Test
  void 머리_표에_값을_두는_종류도_되돌린다_데이터_설계의_컬럼() throws Exception {
    String records = "/api/v1/projects/" + project + "/records";
    String table =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            records,
                            """
                            {"kind":"테이블","title":"주문","field_values":{"tbl.lname":"주문","tbl.type":"기본",
                             "tbl.view":"둘 다"}}
                            """,
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String column =
        """
        "field_values":{"col.table":"%s","col.order":1,"col.lname":"주문 ID","col.pname":"%s",
         "col.notnull":%s,"col.pii":false,"col.enc":false,"col.view":"둘 다"}
        """;
    String id =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            records,
                            "{\"kind\":\"컬럼\",\"title\":\"주문 ID\","
                                + column.formatted(table, "order_id", "true")
                                + "}",
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    update(id, 1, "\"title\":\"주문 번호\"," + column.formatted(table, "order_no", "false"))
        .andExpect(status().isOk());

    revert(id, 2, 1, admin).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(3));
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.title").value("주문 ID"))
        .andExpect(jsonPath("$.field_values['col.pname']").value("order_id"))
        .andExpect(jsonPath("$.field_values['col.notnull']").value(true))
        .andExpect(jsonPath("$.field_values['col.table']").value(table));
    // 사이 버전은 그대로이고 머리 표에도 버전마다 한 줄
    mvc.perform(get("/api/v1/records/" + id).param("version", "2").cookie(admin))
        .andExpect(jsonPath("$.field_values['col.pname']").value("order_no"));
    assertThat(
            count("select count(*) from mlaa.data_column_version where rec_id = '" + id + "'"))
        .isEqualTo(3);
  }
}
