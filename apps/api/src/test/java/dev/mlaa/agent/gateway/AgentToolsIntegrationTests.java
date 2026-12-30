package dev.mlaa.agent.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 에이전트 도구 — 사람 길과 같은 서비스를 부르는지(같은 입력 → 같은 업무 결과, 출처 · 연결만 다름), 미리보기 · 확정 · 거절 · 접근 기록. 스프링 문맥을 하나만
 * 쓰도록 모아 둔다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class AgentToolsIntegrationTests {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired AgentGateway gateway;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie stranger;
  private String project;
  private String project2;
  private String area;
  private AgentConnection writer;
  private AgentConnection reader;
  private AgentConnection outsider;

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
    stranger = flows.workSession(owner, "stranger@example.test", Seeds.MEMBER_ROLE);
    project = newProject("첫 프로젝트");
    project2 = newProject("둘째 프로젝트");
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
    writer = connection(admin, project, true);
    reader = connection(admin, project, false);
    outsider = connection(stranger, project, true);
  }

  private com.webauthn4j.test.client.ClientPlatform adminDevice;

  // ------------------------------------------------------------------ 도우미

  private String newProject(String name) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private AgentConnection connection(Cookie session, String projectId, boolean write)
      throws Exception {
    UUID account =
        UUID.fromString(
            flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString());
    try (Connection db = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            db.prepareStatement(
                "select l.id, l.mem_id, a.org_id from mlaa.account_link l"
                    + " join mlaa.account a on a.id = l.acc_id"
                    + " where l.acc_id = ? and l.unlinked_at is null")) {
      statement.setObject(1, account);
      try (ResultSet row = statement.executeQuery()) {
        assertThat(row.next()).isTrue();
        CurrentAccount current =
            CurrentAccount.projectConnection(
                account,
                row.getObject(3, UUID.class),
                row.getObject(1, UUID.class),
                row.getObject(2, UUID.class),
                Seeds.agentConnection(
                    postgres,
                    row.getObject(3, UUID.class),
                    account,
                    UUID.fromString(projectId),
                    write),
                "작업");
        return new AgentConnection(current, UUID.fromString(projectId), write);
      }
    }
  }

  private static Map<String, Object> area(String title) {
    return Map.of("kind", "요구사항 문서", "title", title, "field_values", Map.of("rg.status", "후보"));
  }

  private Map<String, Object> req(String title, int order) {
    return Map.of(
        "kind",
        "요구",
        "title",
        title,
        "field_values",
        Map.of("req.class", "기능", "req.status", "후보", "req.group", area, "req.order", order));
  }

  private Map<String, Object> work(String name, int order) {
    return Map.of(
        "kind",
        "WBS 요소",
        "title",
        name,
        "field_values",
        Map.of(
            "wbs.name", name, "wbs.done", "끝났다고 볼 기준", "wbs.level", "작업 패키지", "wbs.order", order));
  }

  private String humanCreate(Map<String, Object> body) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        JSON.writeValueAsString(body),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private ToolResult confirm(
      AgentConnection c, String tool, String requestId, Map<String, Object> args) {
    return gateway.call(c, new ToolCall(tool, requestId, ToolCall.Mode.CONFIRM, args));
  }

  private ToolResult preview(AgentConnection c, String tool, Map<String, Object> args) {
    return gateway.call(c, new ToolCall(tool, null, null, args));
  }

  private ToolResult read(String tool, Map<String, Object> args) {
    return gateway.call(writer, new ToolCall(tool, null, null, args));
  }

  private JsonNode human(String id) throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/records/" + id).cookie(admin)).andExpect(status().isOk()));
  }

  private JsonNode humanGet(String path) throws Exception {
    return flows.body(mvc.perform(get(path).cookie(admin)).andExpect(status().isOk()));
  }

  private int count(String projectId) throws Exception {
    return humanGet("/api/v1/projects/" + projectId + "/records?kind=요구사항 문서").path("items").size();
  }

  private static String idOf(ToolResult result) {
    return JSON.valueToTree(result.body()).path("id").asString();
  }

  /** 서버가 정하는 값(아이디 · 번호 · 시각)을 같은 자리표시로 바꿔, 같은 업무 결과인지 글로 견준다 */
  private static String norm(Object value) {
    return JSON.valueToTree(value)
        .toString()
        .replaceAll("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", "<id>")
        .replaceAll("\\d{4}-\\d{2}-\\d{2}T[0-9:.]+(Z|[+-]\\d{2}:\\d{2})?", "<at>")
        .replaceAll("\\b[A-Z]{1,6}-\\d+\\b", "<no>");
  }

  private long scalar(String sql, Object... args) throws Exception {
    try (Connection db = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement = db.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) {
        statement.setObject(i + 1, args[i]);
      }
      try (ResultSet row = statement.executeQuery()) {
        assertThat(row.next()).isTrue();
        return row.getLong(1);
      }
    }
  }

  private List<String> accessRows(AgentConnection c) throws Exception {
    List<String> rows = new ArrayList<>();
    try (Connection db = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            db.prepareStatement(
                "select tool || '|' || result from mlaa.agent_access_log where conn_id = ?"
                    + " order by at, id")) {
      statement.setObject(1, c.connectionId());
      try (ResultSet row = statement.executeQuery()) {
        while (row.next()) {
          rows.add(row.getString(1));
        }
      }
    }
    return rows;
  }

  /** 출처가 MCP이고 그 연결로 남은 기록 버전 수 / 웹이고 연결이 없는 수 */
  private long versions(String record, String origin, boolean connected) throws Exception {
    return scalar(
        "select count(*) from mlaa.record_version where rec_id = ?::uuid and origin = ? and conn_id is "
            + (connected ? "not null" : "null"),
        record,
        origin);
  }

  private long auditOrigin(String origin) throws Exception {
    return scalar("select count(*) from mlaa.audit_log where origin = ?", origin);
  }

  private String approve(String id, int version) throws Exception {
    JsonNode opened =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"기록(종류 무관)\",\"target_id\":\"%s\",\"target_version\":%d}"
                            .formatted(id, version),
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

  // ------------------------------------------------------------------ 동치: 쓰기 도구 여덟

  @Test
  void 기록_만들기는_사람_길과_업무_결과가_같고_출처_연결만_다르다() throws Exception {
    String viaHuman = humanCreate(req("같은 요구", 1));
    ToolResult viaTool = confirm(writer, "record_create", "eq-create", req("같은 요구", 1));
    String tool = idOf(viaTool);
    assertThat(norm(human(tool))).isEqualTo(norm(human(viaHuman)));
    assertThat(viaTool.targetVersion()).isEqualTo(human(viaHuman).path("version").asInt());
    assertThat(versions(viaHuman, "웹", false)).isOne();
    assertThat(versions(tool, "MCP", true)).isOne();
  }

  @Test
  void 기록_고치기는_사람_길과_업무_결과가_같고_출처_연결만_다르다() throws Exception {
    String a = humanCreate(req("고칠 요구", 1));
    String b = humanCreate(req("고칠 요구", 1));
    Map<String, Object> edit =
        Map.of(
            "base_version",
            1,
            "title",
            "고친 요구",
            "field_values",
            Map.of("req.class", "기능", "req.status", "후보", "req.group", area, "req.order", 2));
    mvc.perform(flows.put("/api/v1/records/" + a, JSON.writeValueAsString(edit), admin))
        .andExpect(status().isOk());
    Map<String, Object> args = new java.util.LinkedHashMap<>(edit);
    args.put("record_id", b);
    confirm(writer, "record_update", "eq-update", args);
    assertThat(norm(human(b))).isEqualTo(norm(human(a)));
    assertThat(human(b).path("version").asInt()).isEqualTo(2);
    assertThat(versions(a, "웹", false)).isEqualTo(2);
    assertThat(versions(b, "MCP", true)).isOne();
  }

  @Test
  void 지우기와_복원은_사람_길과_업무_결과가_같다() throws Exception {
    String a = humanCreate(req("지울 요구", 1));
    String b = humanCreate(req("지울 요구", 1));
    mvc.perform(flows.write("/api/v1/records/" + a + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    confirm(writer, "record_delete", "eq-delete", Map.of("record_id", b, "base_version", 1));
    assertThat(norm(human(b))).isEqualTo(norm(human(a)));
    int after = human(a).path("version").asInt();
    mvc.perform(
            flows.write(
                "/api/v1/records/" + a + "/restore", "{\"base_version\":" + after + "}", admin))
        .andExpect(status().isOk());
    confirm(writer, "record_restore", "eq-restore", Map.of("record_id", b, "base_version", after));
    assertThat(norm(human(b))).isEqualTo(norm(human(a)));
  }

  /** 같은 두 판(제목만 다름)을 사람 길로 쌓은 요구 — 되돌리기 시험의 준비 */
  private String twoVersions(String title) throws Exception {
    String id = humanCreate(req(title, 1));
    Map<String, Object> edit =
        Map.of(
            "base_version",
            1,
            "title",
            title + " 고침",
            "field_values",
            Map.of("req.class", "기능", "req.status", "후보", "req.group", area, "req.order", 1));
    mvc.perform(flows.put("/api/v1/records/" + id, JSON.writeValueAsString(edit), admin))
        .andExpect(status().isOk());
    return id;
  }

  @Test
  @DisplayName("[0023 11-23] 이 판으로 되돌리기는 사람 길과 업무 결과가 같고 새 판으로 쌓이며 출처 연결만 다르다")
  void 되돌리기는_사람_길과_업무_결과가_같다() throws Exception {
    String a = twoVersions("되돌릴 요구");
    String b = twoVersions("되돌릴 요구");
    mvc.perform(
            flows.write(
                "/api/v1/records/" + a + "/revert", "{\"base_version\":2,\"to_version\":1}", admin))
        .andExpect(status().isOk());
    ToolResult viaTool =
        confirm(
            writer,
            "record_revert",
            "eq-revert",
            Map.of("record_id", b, "base_version", 2, "to_version", 1));
    assertThat(norm(human(b))).isEqualTo(norm(human(a)));
    assertThat(human(b).path("version").asInt()).isEqualTo(3);
    assertThat(human(b).path("title").asString()).isEqualTo("되돌릴 요구");
    assertThat(viaTool.targetVersion()).isEqualTo(3);
    assertThat(versions(b, "MCP", true)).isOne();
  }

  @Test
  @DisplayName("[0023 11-22] 되돌리기 미리보기는 판을 쌓지 않고 바뀔 것을 돌려준다")
  void 되돌리기_미리보기는_저장하지_않는다() throws Exception {
    String id = twoVersions("미리 볼 요구");
    JsonNode body =
        json(
            preview(
                writer,
                "record_revert",
                Map.of("record_id", id, "base_version", 2, "to_version", 1)));
    assertThat(body.path("valid").asBoolean()).isTrue();
    assertThat(body.path("changes").size()).isPositive();
    assertThat(human(id).path("version").asInt()).isEqualTo(2);
  }

  @Test
  @DisplayName("[0023 11-23] 승인된 기록의 되돌리기는 422로 거절하고 업무 변화가 없다")
  void 승인된_기록의_되돌리기는_거절한다() throws Exception {
    String id = twoVersions("승인된 요구");
    approve(id, 2);
    JsonNode before = human(id);
    assertThatThrownBy(() ->
            confirm(
                writer,
                "record_revert",
                "rv-approved",
                Map.of("record_id", id, "base_version", 2, "to_version", 1)))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> {
              assertThat(e.errorCode().status().value()).isEqualTo(422);
              assertThat(e.getMessage()).contains("승인된 기록은 변경 요청으로만 바꿉니다");
            });
    assertThat(human(id)).isEqualTo(before);
  }

  @Test
  void 여러_기록_한_처리는_사람_길과_업무_결과가_같다() throws Exception {
    Map<String, Object> items =
        Map.of("items", List.of(batchItem("k1", "일괄 하나", 1), batchItem("k2", "일괄 둘", 2)));
    Map<String, Object> request = new java.util.LinkedHashMap<>(items);
    request.put("mode", "전부 아니면 없음");
    JsonNode viaHuman =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records:batch",
                        JSON.writeValueAsString(request),
                        admin))
                .andExpect(status().isCreated()));
    ToolResult viaTool = confirm(writer, "records_batch", "eq-batch", items);
    JsonNode tool = JSON.valueToTree(viaTool.body());
    assertThat(norm(tool.path("results"))).isEqualTo(norm(viaHuman.path("results")));
    assertThat(viaHuman.path("results").size()).isEqualTo(2);
  }

  private Map<String, Object> batchItem(String key, String title, int order) {
    Map<String, Object> item = new java.util.LinkedHashMap<>(req(title, order));
    item.put("op", "만들기");
    item.put("client_key", key);
    return item;
  }

  @Test
  void 변경_요청_올리기는_사람_길과_업무_결과가_같고_출처_연결만_다르다() throws Exception {
    String a = humanCreate(req("제안 대상", 1));
    String b = humanCreate(req("제안 대상", 1));
    Map<String, Object> body =
        Map.of(
            "reason",
            "문구를 다듬는다",
            "targets",
            List.of(
                Map.of(
                    "target_id",
                    "%s",
                    "seen_ver",
                    1,
                    "changes",
                    List.of(Map.of("path", Map.of("field", "title"), "new_value", "다듬은 제목")))));
    String text = JSON.writeValueAsString(body);
    String viaHuman =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/change-requests",
                            text.replace("%s", a),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    @SuppressWarnings("unchecked")
    Map<String, Object> args = JSON.readValue(text.replace("%s", b), Map.class);
    String viaTool = idOf(confirm(writer, "change_request_create", "eq-cr", args));
    assertThat(norm(humanGet("/api/v1/change-requests/" + viaTool)))
        .isEqualTo(norm(humanGet("/api/v1/change-requests/" + viaHuman)));
    assertThat(
            scalar(
                "select count(*) from mlaa.change_request where id = ?::uuid and origin = 'MCP'"
                    + " and conn_id is not null",
                viaTool))
        .isOne();
    assertThat(
            scalar(
                "select count(*) from mlaa.change_request where id = ?::uuid and origin = '웹'"
                    + " and conn_id is null",
                viaHuman))
        .isOne();
  }

  @Test
  void 추적_링크_잇기는_사람_길과_업무_결과가_같다() throws Exception {
    String from = humanCreate(req("출발", 1));
    String to1 = humanCreate(req("상대", 2));
    String to2 = humanCreate(req("상대", 2));
    long before = auditOrigin("MCP");
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                    .formatted(from, to1),
                admin))
        .andExpect(status().isCreated());
    int known = humanGet("/api/v1/records/" + from + "/trace-links").path("items").size();
    confirm(
        writer,
        "trace_link_create",
        "eq-link",
        Map.of("from_id", from, "to_id", to2, "to_ver", 1, "kind", "관련"));
    JsonNode links = humanGet("/api/v1/records/" + from + "/trace-links").path("items");
    assertThat(links.size()).isEqualTo(known + 1);
    // 같은 종류로 이은 두 줄은 상대 아이디만 다르다
    List<String> made = new ArrayList<>();
    for (JsonNode link : links) {
      String line = norm(link);
      if (link.toString().contains(to1) || link.toString().contains(to2)) {
        made.add(line);
      }
    }
    assertThat(made).hasSize(2);
    assertThat(made.get(0)).isEqualTo(made.get(1));
    assertThat(auditOrigin("MCP")).isGreaterThan(before);
  }

  @Test
  void 추적_링크_끊기는_줄을_남기고_끊은_때를_적으며_대상은_출발_기록이다() throws Exception {
    String from = humanCreate(req("끊을 출발", 1));
    String to = humanCreate(req("끊을 상대", 2));
    String linkId =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/trace-links",
                            "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                                .formatted(from, to),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    int version = human(from).path("version").asInt();
    Map<String, Object> args = Map.of("trace_link_id", linkId, "base_version", version);

    // 미리보기는 끊지 않는다
    preview(writer, "trace_link_end", args);
    assertThat(
            scalar(
                "select count(*) from mlaa.trace_link where id = ?::uuid and ended_at is null",
                linkId))
        .isOne();

    confirm(writer, "trace_link_end", "tl-end-1", args);
    // 줄은 남고 끊은 때만 적힌다 — 사람 화면의 끊긴 것 포함 목록에 보인다
    assertThat(
            scalar(
                "select count(*) from mlaa.trace_link where id = ?::uuid and ended_at is not null",
                linkId))
        .isOne();
    assertThat(humanGet("/api/v1/records/" + from + "/trace-links").path("items").toString())
        .doesNotContain(linkId);
    assertThat(
            humanGet("/api/v1/records/" + from + "/trace-links?include=ended")
                .path("items")
                .toString())
        .contains(linkId);
    // 접근 기록의 대상은 링크의 출발 기록(링크 줄은 기록이 아니다)
    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_log where tool = 'trace_link_end'"
                    + " and result = '허용' and target_id = ?::uuid",
                from))
        .isOne();
    // 이미 끊은 링크 · 없는 링크는 끊지 못한다
    assertThatThrownBy(() -> confirm(writer, "trace_link_end", "tl-end-2", args))
        .isInstanceOf(MlaaException.class);
    assertThatThrownBy(() ->
            confirm(
                writer,
                "trace_link_end",
                "tl-end-3",
                Map.of("trace_link_id", UUID.randomUUID().toString(), "base_version", 1)))
        .isInstanceOf(MlaaException.class);
  }

  @Test
  void 결정은_에이전트가_제안으로_적을_수_있다() throws Exception {
    Map<String, Object> decision =
        Map.of(
            "kind",
            "결정",
            "title",
            "로그는 90일 보관",
            "field_values",
            Map.of(
                "dec.date", "2026-12-15",
                "dec.owner", memberOf("admin@example.test"),
                "dec.status", "제안"));
    String id = idOf(confirm(writer, "record_create", "dec-1", decision));
    assertThat(human(id).path("kind").asString()).isEqualTo("결정");
    assertThat(
            scalar(
                "select count(*) from mlaa.record_version where rec_id = ?::uuid and origin = 'MCP'",
                id))
        .isOne();
  }

  @Test
  void 결정_요청은_에이전트가_올릴_수_있고_사람_목록에_보인다() throws Exception {
    Map<String, Object> question =
        Map.of(
            "kind",
            "결정 요청",
            "title",
            "로그 보관 기간",
            "field_values",
            Map.of(
                "ji.question",
                "운영 로그를 얼마나 보관할까요",
                "ji.class",
                "환경·비용",
                "ji.kind",
                "비용",
                "ji.noreco_reason",
                "보관 비용을 아직 재지 않았습니다",
                "opt_lines",
                List.of(
                    Map.of("client_line_key", "o1", "opt.name", "30일", "opt.effect", "비용이 적다"),
                    Map.of("client_line_key", "o2", "opt.name", "1년", "opt.effect", "추적이 길다"))));
    String id = idOf(confirm(writer, "record_create", "dq-1", question));
    assertThat(human(id).path("kind").asString()).isEqualTo("결정 요청");
    assertThat(
            scalar(
                "select count(*) from mlaa.record_version where rec_id = ?::uuid and origin = 'MCP'",
                id))
        .isOne();
  }

  @Test
  void 작업_의존_잇기는_사람_길과_업무_결과가_같다() throws Exception {
    String before = humanCreate(work("앞 작업", 1));
    String a = humanCreate(work("뒤 작업", 2));
    String b = humanCreate(work("뒤 작업", 2));
    mvc.perform(
            flows.write(
                "/api/v1/records/" + a + "/dependencies",
                "{\"before_id\":\"%s\",\"kind\":\"실행 선행\",\"base_version\":1}".formatted(before),
                admin))
        .andExpect(status().isOk());
    confirm(
        writer,
        "work_dependency_create",
        "eq-dep",
        Map.of("record_id", b, "before_id", before, "kind", "실행 선행", "base_version", 1));
    assertThat(norm(humanGet("/api/v1/records/" + b + "/dependencies")))
        .isEqualTo(norm(humanGet("/api/v1/records/" + a + "/dependencies")));
  }

  // ------------------------------------------------------------------ 동치: 읽기 도구 대표

  @Test
  void 일정_쓰기는_연결의_책임_구성원이_화면에서_하는_것과_같은_검사와_판정을_받는다() throws Exception {
    // 값 검사가 같다 — 단계는 맨 위 작업에만, 결과도 사람 길과 같다
    Map<String, Object> top =
        Map.of(
            "kind",
            "WBS 요소",
            "title",
            "개발 묶음",
            "field_values",
            Map.of("wbs.name", "개발 묶음", "wbs.level", "요약", "wbs.order", 1, "wbs.phase", "개발"));
    String viaHuman = humanCreate(top);
    String viaTool = idOf(confirm(writer, "record_create", "wbs-top", top));
    assertThat(norm(human(viaTool))).isEqualTo(norm(human(viaHuman)));
    Map<String, Object> child =
        Map.of(
            "kind",
            "WBS 요소",
            "title",
            "하위",
            "field_values",
            Map.of(
                "wbs.name",
                "하위",
                "wbs.done",
                "기준",
                "wbs.level",
                "작업 패키지",
                "wbs.order",
                1,
                "wbs.parent",
                viaTool,
                "wbs.phase",
                "시험"));
    assertThatThrownBy(() -> confirm(writer, "record_create", "wbs-child", child))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(422));

    // 판정이 같다 — 쓰기 권한만 있는 구성원의 연결은 담당이 되기 전에는 상태를 고르지 못한다
    Cookie editor = flows.workSession(owner, "editor@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, editor, Seeds.PROJECT_MEMBER_ROLE, project);
    AgentConnection editing = connection(editor, project, true);
    String task = humanCreate(work("맡을 작업", 2));
    Map<String, Object> pick =
        Map.of(
            "record_id",
            task,
            "base_version",
            1,
            "title",
            "맡을 작업",
            "field_values",
            Map.of(
                "wbs.name",
                "맡을 작업",
                "wbs.done",
                "끝났다고 볼 기준",
                "wbs.level",
                "작업 패키지",
                "wbs.order",
                2,
                "wbs.status",
                "진행 중"));
    assertThatThrownBy(() -> confirm(editing, "record_update", "wbs-pick-1", pick))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(403));
    assertThat(human(task).path("version").asInt()).isOne();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + task + "/assignment",
                "{\"member_id\":\"%s\",\"current_assignment_id\":null}"
                    .formatted(memberOf("editor@example.test")),
                owner))
        .andExpect(status().isOk());
    confirm(editing, "record_update", "wbs-pick-2", pick);
    assertThat(human(task).path("field_values").path("wbs.status").asString()).isEqualTo("진행 중");
    assertThat(versions(task, "MCP", true)).isOne();
  }

  private String memberOf(String email) throws Exception {
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement =
            connection.prepareStatement("select id::text from mlaa.member where email = ?")) {
      statement.setString(1, email);
      try (var row = statement.executeQuery()) {
        assertThat(row.next()).isTrue();
        return row.getString(1);
      }
    }
  }

  @Test
  void 읽기_도구는_사람_길과_같은_내용을_돌려준다() throws Exception {
    String id = humanCreate(req("읽을 요구", 1));
    assertThat(norm(read("record_get", Map.of("record_id", id)).body())).isEqualTo(norm(human(id)));
    assertThat(norm(read("requirement_list", Map.of()).body()))
        .isEqualTo(norm(humanGet("/api/v1/projects/" + project + "/requirements")));
    assertThat(norm(read("area_list", Map.of()).body()))
        .isEqualTo(norm(humanGet("/api/v1/projects/" + project + "/requirement-areas")));
  }

  // ------------------------------------------------------------------ 목록 · 권한

  @Test
  void 도구_목록은_유효_권한_안의_도구만_낸다() throws Exception {
    List<String> writes =
        List.of(
            "record_create",
            "record_update",
            "record_delete",
            "record_restore",
            "record_revert",
            "records_batch",
            "change_request_create",
            "trace_link_create",
            "work_dependency_create");
    assertThat(gateway.tools(writer).tools()).contains("record_get").containsAnyElementsOf(writes);
    // 읽기만 허용한 연결 — 쓰기 도구가 하나도 없다
    assertThat(gateway.tools(reader).tools())
        .contains("record_get")
        .doesNotContainAnyElementsOf(writes);
    // 프로젝트에서 아무 권한이 없는 계정 — 도구가 없다
    assertThat(gateway.tools(outsider).tools()).isEmpty();
    int before = count(project);
    assertThatThrownBy(() -> confirm(outsider, "record_create", "out-1", area("몰래")))
        .isInstanceOf(MlaaException.class);
    assertThat(count(project)).isEqualTo(before);
  }

  @Test
  void 종류_목록에는_에이전트가_쓸_수_있는_종류만_있다() {
    AgentGateway.ToolView create =
        gateway.catalog(writer).tools().stream()
            .filter(t -> t.name().equals("record_create"))
            .findFirst()
            .orElseThrow();
    String schema = JSON.valueToTree(create.inputSchema()).toString();
    assertThat(schema).contains("요구사항 문서").contains("WBS 요소").contains("결정 요청");
    // 설계 종류의 쓰기 행위는 아직 열려 있지 않다
    assertThat(schema).doesNotContain("화면 설계");
  }

  // ------------------------------------------------------------------ 미리보기 · 확정 · 요청 번호

  @Test
  void 미리보기는_저장하지_않고_확정만_저장한다() throws Exception {
    int before = count(project);
    ToolResult preview = preview(writer, "record_create", area("미리보기"));
    assertThat(JSON.valueToTree(preview.body()).path("valid").asBoolean()).isTrue();
    assertThat(count(project)).isEqualTo(before);
    confirm(writer, "record_create", "pv-1", area("미리보기"));
    assertThat(count(project)).isEqualTo(before + 1);
  }

  @Test
  void 같은_요청_번호로_다시_부르면_처음_결과를_돌려주고_더_저장하지_않는다() throws Exception {
    ToolResult first = confirm(writer, "record_create", "same-1", area("한 번만"));
    int after = count(project);
    ToolResult second = confirm(writer, "record_create", "same-1", area("한 번만"));
    assertThat(idOf(second)).isEqualTo(idOf(first));
    assertThat(count(project)).isEqualTo(after);
  }

  @Test
  void 미리보기와_거부된_미리보기도_접근_기록에_남는다() throws Exception {
    preview(writer, "record_create", area("남길 미리보기"));
    assertThat(accessRows(writer)).contains("record_create|미리보기");
    String id = humanCreate(req("승인될 요구", 1));
    approve(id, 1);
    // 승인된 적 있는 기록을 지우는 미리보기는 거부되고, 그 거부도 남는다
    assertThatThrownBy(
            () -> preview(writer, "record_delete", Map.of("record_id", id, "base_version", 1)))
        .isInstanceOf(MlaaException.class);
    assertThat(accessRows(writer)).contains("record_delete|거부");
  }

  @Test
  void 지우기_미리보기도_공통_영역과_요구가_가리키는_영역을_실제_지우기처럼_거부한다() throws Exception {
    String common = null;
    for (JsonNode item : humanGet("/api/v1/projects").path("items")) {
      if (item.path("id").asString().equals(project)) {
        common = item.path("common_area_id").asString();
      }
    }
    String commonArea = common;
    assertThat(commonArea).isNotNull();
    humanCreate(req("가리키는 요구", 1));
    assertThatThrownBy(() ->
            preview(writer, "record_delete", Map.of("record_id", commonArea, "base_version", 1)))
        .isInstanceOf(MlaaException.class)
        .hasMessageContaining("공통 기능 영역은 지우지 못합니다");
    assertThatThrownBy(
            () -> preview(writer, "record_delete", Map.of("record_id", area, "base_version", 1)))
        .isInstanceOf(MlaaException.class)
        .hasMessageContaining("가리키는 요구 1건");
    // 미리보기 거부는 아무것도 옮기지 않는다
    human(commonArea);
    human(area);
  }

  // ------------------------------------------------------------------ 거절

  @Test
  void 쓰기를_허용하지_않은_연결은_쓰기_도구를_부를_수_없다() {
    assertThatThrownBy(() -> confirm(reader, "record_create", "ro-1", area("거절")))
        .isInstanceOf(MlaaException.class)
        .hasMessageContaining("읽기만");
  }

  @Test
  void 일괄_쓰기의_되는_것만은_422로_거절하고_아무것도_남기지_않는다() throws Exception {
    Map<String, Object> args =
        Map.of("write_mode", "되는 것만", "items", List.of(batchItem("k1", "일괄", 1)));
    int before = humanGet("/api/v1/projects/" + project + "/requirements").path("items").size();
    assertThatThrownBy(() -> confirm(writer, "records_batch", "wm-1", args))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(422));
    assertThat(humanGet("/api/v1/projects/" + project + "/requirements").path("items").size())
        .isEqualTo(before);
  }

  @Test
  void 승인본_고치기는_422이고_승인된_적_있는_기록_지우기는_거부되며_업무_변화가_없다() throws Exception {
    String id = humanCreate(req("승인될 요구", 1));
    approve(id, 1);
    JsonNode before = human(id);
    assertThatThrownBy(() ->
            confirm(
                writer,
                "record_update",
                "ap-1",
                Map.of("record_id", id, "base_version", 1, "title", "바꿈")))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(422));
    long denied =
        scalar(
            "select count(*) from mlaa.audit_log where conn_id = ? and decision = '거부'",
            writer.connectionId());
    assertThatThrownBy(() ->
            confirm(writer, "record_delete", "ap-2", Map.of("record_id", id, "base_version", 1)))
        .isInstanceOf(MlaaException.class);
    assertThat(
            scalar(
                "select count(*) from mlaa.audit_log where conn_id = ? and decision = '거부'",
                writer.connectionId()))
        .isGreaterThan(denied);
    assertThat(human(id)).isEqualTo(before);
  }

  @Test
  void 비밀값_모양의_글은_저장_전에_거절된다() throws Exception {
    int before = count(project);
    String key = "AK" + "IA" + "B".repeat(16);
    assertThatThrownBy(() ->
            confirm(
                writer,
                "record_create",
                "sec-1",
                Map.of("kind", "요구사항 문서", "title", "키 " + key, "field_values", Map.of())))
        .isInstanceOf(MlaaException.class);
    assertThat(count(project)).isEqualTo(before);
  }

  @Test
  void 다른_프로젝트_기록은_읽을_수_없다() throws Exception {
    String foreign = flows.functionArea(admin, project2);
    assertThatThrownBy(() -> read("record_get", Map.of("record_id", foreign)))
        .isInstanceOf(RuntimeException.class);
  }

  @Test
  void 휴지통에_없는_기록의_복원은_거절하고_지운_기록은_복원된다() throws Exception {
    String id = flows.functionArea(admin, project);
    int version = human(id).path("version").asInt();
    assertThatThrownBy(() ->
            confirm(
                writer, "record_restore", "rs-1", Map.of("record_id", id, "base_version", version)))
        .isInstanceOf(RuntimeException.class);
    confirm(writer, "record_delete", "del-1", Map.of("record_id", id, "base_version", version));
    int afterDelete = human(id).path("version").asInt();
    confirm(writer, "record_restore", "rs-2", Map.of("record_id", id, "base_version", afterDelete));
    assertThat(human(id).path("title").asString()).isEqualTo("로그인");
  }

  // ------------------------------------------------------------------ 일정 도구 · 담당

  private String link(String after, String before) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/records/" + after + "/dependencies",
                        "{\"before_id\":\"%s\",\"kind\":\"실행 선행\",\"base_version\":%d}"
                            .formatted(before, human(after).path("version").asInt()),
                        admin))
                .andExpect(status().isOk()))
        .path("id")
        .asString();
  }

  private long openDependencies() throws Exception {
    return scalar("select count(*) from mlaa.wbs_dependency where ended_at is null");
  }

  private long assignmentRows() throws Exception {
    return scalar("select count(*) from mlaa.assignment");
  }

  private static JsonNode json(ToolResult result) {
    return JSON.valueToTree(result.body());
  }

  private static Map<String, Object> assign(String record, String member, String current) {
    Map<String, Object> args = new java.util.LinkedHashMap<>();
    args.put("record_id", record);
    args.put("member_id", member);
    args.put("current_assignment_id", current);
    return args;
  }

  @Test
  void 다음_작업과_진행_상태는_화면_조회와_같은_값이다() throws Exception {
    String before = humanCreate(work("앞 작업", 1));
    String after = humanCreate(work("뒤 작업", 2));
    link(after, before);
    ToolResult next = read("next_work", Map.of());
    assertThat(norm(next.body()))
        .isEqualTo(norm(humanGet("/api/v1/projects/" + project + "/next-work")));
    assertThat(next.returned()).extracting(t -> t.recordId().toString()).containsExactly(before);
    ToolResult state = read("work_status", Map.of("record_id", after));
    assertThat(json(state)).isEqualTo(humanGet("/api/v1/records/" + after + "/work-status"));
    assertThat(json(state).path("waiting_kind").asString()).isEqualTo("앞 작업");
    // 작업이 아닌 기록은 화면처럼 없는 것으로 답한다
    String requirement = humanCreate(req("작업이 아닌 것", 3));
    assertThatThrownBy(() -> read("work_status", Map.of("record_id", requirement)))
        .isInstanceOf(MlaaException.class);
  }

  @Test
  void 의존_끊기는_미리보기에서_저장하지_않고_확정에서_끊는다() throws Exception {
    String before = humanCreate(work("앞 작업", 1));
    String after = humanCreate(work("뒤 작업", 2));
    String dependency = link(after, before);
    Map<String, Object> args =
        Map.of("dependency_id", dependency, "base_version", human(after).path("version").asInt());
    long open = openDependencies();
    ToolResult preview = preview(writer, "work_dependency_end", args);
    assertThat(json(preview).path("would").asString()).isEqualTo("end");
    assertThat(openDependencies()).isEqualTo(open);
    ToolResult ended = confirm(writer, "work_dependency_end", "end-1", args);
    assertThat(openDependencies()).isEqualTo(open - 1);
    assertThat(ended.target().toString()).isEqualTo(after);
    // 같은 요청 ID를 다시 보내면 처음 결과를 돌려주고, 새 요청이면 이미 끊었다고 거절한다
    assertThat(json(confirm(writer, "work_dependency_end", "end-1", args)).path("ended_at"))
        .isEqualTo(json(ended).path("ended_at"));
    assertThatThrownBy(() -> confirm(writer, "work_dependency_end", "end-2", args))
        .hasMessageEndingWith("이미 끊은 의존입니다");
  }

  @Test
  void 승인된_작업의_의존_끊기는_화면과_같은_문장으로_거절한다() throws Exception {
    String before = humanCreate(work("앞 작업", 1));
    String after = humanCreate(work("뒤 작업", 2));
    String dependency = link(after, before);
    int version = human(after).path("version").asInt();
    approve(after, version);
    long open = openDependencies();
    String screen =
        mvc.perform(
                flows.write(
                    "/api/v1/dependencies/" + dependency + "/end",
                    "{\"base_version\":%d}".formatted(version),
                    admin))
            .andExpect(status().is4xxClientError())
            .andReturn()
            .getResponse()
            .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    assertThatThrownBy(() ->
            confirm(
                writer,
                "work_dependency_end",
                "end-approved",
                Map.of("dependency_id", dependency, "base_version", version)))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e ->
                assertThat(screen)
                    .contains(e.getMessage().substring(e.getMessage().indexOf(": ") + 2)))
        .hasMessageContaining("승인된 작업의 선후 관계");
    assertThat(openDependencies()).isEqualTo(open);
  }

  @Test
  void 다른_프로젝트_연결은_의존을_끊지_못한다() throws Exception {
    String before = humanCreate(work("앞 작업", 1));
    String after = humanCreate(work("뒤 작업", 2));
    String dependency = link(after, before);
    AgentConnection elsewhere = connection(admin, project2, true);
    assertThatThrownBy(() ->
            confirm(
                elsewhere,
                "work_dependency_end",
                "end-else",
                Map.of("dependency_id", dependency, "base_version", 1)))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(404));
    assertThat(openDependencies()).isOne();
  }

  @Test
  void 담당_정하기는_담당_권한을_가진_쓰기_연결에만_보인다() throws Exception {
    assertThat(gateway.tools(writer).tools()).contains("assignment_set");
    assertThat(gateway.tools(reader).tools())
        .doesNotContain("assignment_set")
        .contains("project_members", "next_work", "work_status");
    // 행위의 MCP 칸이 꺼지면 권한이 있어도 목록에서 빠진다
    Seeds.run(postgres, "update mlaa.action set mcp_ok = false where id = 'P-ASSIGN'");
    assertThat(gateway.tools(writer).tools()).doesNotContain("assignment_set");
  }

  @Test
  void 담당_정하기는_미리보기_확정_풀기가_되고_화면과_같은_값이_남는다() throws Exception {
    String task = humanCreate(work("맡길 작업", 1));
    String member = memberOf("admin@example.test");
    ToolResult preview = preview(writer, "assignment_set", assign(task, member, null));
    assertThat(json(preview).path("would").asString()).isEqualTo("assign");
    assertThat(assignmentRows()).isZero();
    confirm(writer, "assignment_set", "as-1", assign(task, member, null));
    assertThat(assignmentRows()).isOne();
    JsonNode screen = humanGet("/api/v1/records/" + task + "/assignment");
    JsonNode got = json(read("record_get", Map.of("record_id", task)));
    assertThat(got.path("direct_assignment")).isEqualTo(screen.path("direct_assignment"));
    assertThat(got.path("direct_assignment").path("member_id").asString()).isEqualTo(member);
    // 본 담당 줄이 지금과 다르면 충돌
    assertThatThrownBy(() -> confirm(writer, "assignment_set", "as-2", assign(task, null, null)))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(409));
    String current = got.path("direct_assignment").path("id").asString();
    confirm(writer, "assignment_set", "as-3", assign(task, null, current));
    assertThat(scalar("select count(*) from mlaa.assignment where ended_at is null")).isZero();
    // 담당을 둘 수 없는 종류
    String decisionless =
        humanCreate(
            Map.of(
                "kind",
                "WBS 요소",
                "title",
                "구성원이 아닌 담당",
                "field_values",
                Map.of(
                    "wbs.name",
                    "구성원이 아닌 담당",
                    "wbs.done",
                    "기준",
                    "wbs.level",
                    "작업 패키지",
                    "wbs.order",
                    9)));
    assertThatThrownBy(() ->
            confirm(
                writer,
                "assignment_set",
                "as-4",
                assign(decisionless, UUID.randomUUID().toString(), null)))
        .hasMessageEndingWith("이 조직에서 담당을 맡을 수 있는 구성원이 아닙니다");

    String boundary =
        humanCreate(Map.of("kind", "신뢰 경계", "title", "바깥 경계", "field_values", Map.of()));
    assertThatThrownBy(
            () -> confirm(writer, "assignment_set", "as-5", assign(boundary, member, null)))
        .hasMessageEndingWith("담당을 둘 수 없는 기록 종류입니다");
    assertThat(json(read("record_get", Map.of("record_id", boundary))).has("direct_assignment"))
        .isFalse();
  }

  @Test
  void 담당_정하기의_같은_요청_ID는_다른_기록에_다시_쓰지_못한다() throws Exception {
    String first = humanCreate(work("첫 작업", 1));
    String second = humanCreate(work("둘째 작업", 2));
    String member = memberOf("admin@example.test");
    confirm(writer, "assignment_set", "same-id", assign(first, member, null));
    assertThatThrownBy(
            () -> confirm(writer, "assignment_set", "same-id", assign(second, member, null)))
        .isInstanceOf(MlaaException.class);
    assertThat(assignmentRows()).isOne();
  }

  @Test
  void 담당_정하기에_여러_기록을_넣으면_입력_모양에서_거절한다() throws Exception {
    String first = humanCreate(work("첫 작업", 1));
    String second = humanCreate(work("둘째 작업", 2));
    String member = memberOf("admin@example.test");
    Map<String, Object> array = assign(first, member, null);
    array.put("record_id", List.of(first, second));
    Map<String, Object> extra = assign(first, member, null);
    extra.put("record_ids", List.of(second));
    for (Map<String, Object> bad : List.of(array, extra)) {
      assertThatThrownBy(() -> confirm(writer, "assignment_set", "many", bad))
          .isInstanceOfSatisfying(
              MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(422));
    }
    assertThat(assignmentRows()).isZero();
    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_log where tool = 'assignment_set'"
                    + " and target_id is null"))
        .isEqualTo(2);
  }

  @Test
  void 편집자_연결의_담당_정하기는_거부되고_거부가_감사에_남는다() throws Exception {
    flows.grantProjectRole(admin, stranger, Seeds.PROJECT_MEMBER_ROLE, project);
    AgentConnection editor = connection(stranger, project, true);
    String task = humanCreate(work("맡길 작업", 1));
    assertThat(gateway.tools(editor).tools())
        .contains("project_members", "work_dependency_end")
        .doesNotContain("assignment_set");
    assertThatThrownBy(() ->
            confirm(
                editor,
                "assignment_set",
                "ed-1",
                assign(task, memberOf("stranger@example.test"), null)))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.errorCode().status().value()).isEqualTo(403));
    assertThat(assignmentRows()).isZero();
    assertThat(
            scalar(
                "select count(*) from mlaa.audit_log where conn_id = ? and decision = '거부'",
                editor.connectionId()))
        .isOne();
  }

  @Test
  void 구성원_읽기는_구성원마다_한_줄이고_메일이_없고_쪽을_나눈다() throws Exception {
    flows.grantProjectRole(admin, stranger, Seeds.PROJECT_MEMBER_ROLE, project);
    flows.grantProjectRole(admin, stranger, Seeds.VIEWER_ROLE, project);
    JsonNode all = json(read("project_members", Map.of()));
    assertThat(all.toString()).doesNotContain("@").doesNotContain("mail");
    List<String> ids = new java.util.ArrayList<>();
    all.path("items").forEach(item -> ids.add(item.path("member_id").asString()));
    assertThat(ids).doesNotHaveDuplicates().contains(memberOf("stranger@example.test"));
    assertThat(all.path("total").asInt()).isEqualTo(ids.size()).isGreaterThan(1);
    for (JsonNode item : all.path("items")) {
      if (item.path("member_id").asString().equals(memberOf("stranger@example.test"))) {
        assertThat(item.path("role_ids").size()).isEqualTo(2);
      }
    }
    JsonNode second = json(read("project_members", Map.of("page", 2, "size", 1)));
    assertThat(second.path("items").size()).isOne();
    assertThat(second.path("items").get(0).path("member_id").asString()).isEqualTo(ids.get(1));
    assertThat(second.path("total").asInt()).isEqualTo(ids.size());
  }

  /** 그 연결 · 도구의 마지막 허용 줄 — 「호출 대상|돌려준 대상 수」 */
  private String lastAllowedTarget(AgentConnection c, String tool) throws Exception {
    try (Connection db = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            db.prepareStatement(
                "select coalesce(l.target_id::text, '-') || '|' || (select count(*) from"
                    + " mlaa.agent_access_target t where t.org_id = l.org_id and t.id = l.id)"
                    + " from mlaa.agent_access_log l where l.conn_id = ? and l.tool = ?"
                    + " and l.result = '허용' order by l.at desc, l.id desc limit 1")) {
      statement.setObject(1, c.connectionId());
      statement.setString(2, tool);
      try (ResultSet row = statement.executeQuery()) {
        assertThat(row.next()).as(tool + " 허용 줄").isTrue();
        return row.getString(1);
      }
    }
  }

  @Test
  void 의존_끊기_담당_정하기_구성원_읽기의_접근_기록_대상은_닿은_작업_기록뿐이다() throws Exception {
    String before = humanCreate(work("앞 작업", 1));
    String after = humanCreate(work("뒤 작업", 2));
    String dependency = link(after, before);
    confirm(
        writer,
        "work_dependency_end",
        "tg-1",
        Map.of("dependency_id", dependency, "base_version", human(after).path("version").asInt()));
    // 의존 줄은 기록이 아니다 — 대상은 그 의존의 뒤 작업 하나
    assertThat(lastAllowedTarget(writer, "work_dependency_end")).isEqualTo(after + "|0");

    String task = humanCreate(work("맡길 작업", 3));
    confirm(writer, "assignment_set", "tg-2", assign(task, memberOf("admin@example.test"), null));
    // 담당 줄도 기록이 아니다 — 대상은 그 작업 하나
    assertThat(lastAllowedTarget(writer, "assignment_set")).isEqualTo(task + "|0");

    read("project_members", Map.of());
    // 구성원 줄은 기록이 아니다 — 호출 줄만 남고 돌려준 대상은 없다
    assertThat(lastAllowedTarget(writer, "project_members")).isEqualTo("-|0");
  }

  @Test
  void 값_칸이_다른_프로젝트_기록을_가리키면_없는_기록과_같은_글로_거절한다() throws Exception {
    String foreignArea = flows.functionArea(admin, project2);
    java.util.function.Function<String, Map<String, Object>> requirement =
        group ->
            Map.of(
                "kind",
                "요구",
                "title",
                "영역 참조",
                "field_values",
                Map.of("req.class", "기능", "req.status", "후보", "req.group", group, "req.order", 1));

    MlaaException other = refused("record_create", "vf-1", requirement.apply(foreignArea));
    MlaaException none =
        refused("record_create", "vf-2", requirement.apply(UUID.randomUUID().toString()));

    assertThat(other).as("다른 프로젝트 영역").isNotNull();
    assertThat(none).as("없는 영역").isNotNull();
    assertThat(other.errorCode()).isEqualTo(none.errorCode());
    assertThat(other.getMessage()).isEqualTo(none.getMessage());
  }

  // ------------------------------------------------------------------ 호출이 가리킨 모든 기록 · 행위 정하기

  /** 둘째 프로젝트의 승인된 요구 — 연결(첫 프로젝트)에서는 없는 기록이어야 한다 */
  private String foreignApproved() throws Exception {
    flows.grantApprover(postgres, admin, project2);
    String otherArea = flows.functionArea(admin, project2);
    Map<String, Object> body =
        Map.of(
            "kind",
            "요구",
            "title",
            "다른 프로젝트의 요구",
            "field_values",
            Map.of("req.class", "기능", "req.status", "후보", "req.group", otherArea, "req.order", 1));
    String id =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project2 + "/records",
                            JSON.writeValueAsString(body),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    approve(id, 1);
    return id;
  }

  private static Map<String, Object> editItem(String key, String record, int version) {
    return Map.of(
        "op",
        "고치기",
        "client_key",
        key,
        "record_id",
        record,
        "base_version",
        version,
        "field_values",
        Map.of());
  }

  private static Map<String, Object> target(String record) {
    return Map.of(
        "target_id",
        record,
        "seen_ver",
        99,
        "changes",
        List.of(Map.of("path", Map.of("field", "title"), "new_value", "바꾼 제목")));
  }

  private MlaaException refused(String tool, String requestId, Map<String, Object> args) {
    return org.assertj.core.api.Assertions.catchThrowableOfType(
        MlaaException.class, () -> confirm(writer, tool, requestId, args));
  }

  private long saved() throws Exception {
    return scalar("select count(*) from mlaa.record_version")
        + scalar("select count(*) from mlaa.wbs_dependency")
        + scalar("select count(*) from mlaa.trace_link");
  }

  @Test
  void 둘째_자리의_다른_프로젝트_기록은_없는_기록과_똑같이_거절하고_아무것도_하지_않는다() throws Exception {
    String mine = humanCreate(req("내 요구", 1));
    String myWork = humanCreate(work("내 작업", 1));
    String foreign = foreignApproved();
    long before = saved();
    List<java.util.function.Function<String, Map.Entry<String, Map<String, Object>>>> calls =
        List.of(
            id ->
                Map.entry(
                    "trace_link_create",
                    Map.of("from_id", mine, "to_id", id, "to_ver", 99, "kind", "관련")),
            id ->
                Map.entry(
                    "records_batch",
                    Map.of("items", List.of(batchItem("k1", "새 요구", 2), editItem("k2", id, 99)))),
            id ->
                Map.entry(
                    "change_request_create",
                    Map.of("reason", "고침", "targets", List.of(target(mine), target(id)))),
            id ->
                Map.entry(
                    "work_dependency_create",
                    Map.of("record_id", myWork, "before_id", id, "base_version", 1)));
    int n = 0;
    for (var call : calls) {
      var other = call.apply(foreign);
      var none = call.apply(UUID.randomUUID().toString());
      MlaaException first = refused(other.getKey(), "far-" + n++, other.getValue());
      MlaaException second = refused(none.getKey(), "far-" + n++, none.getValue());
      assertThat(first.errorCode().status().value()).as(other.getKey()).isEqualTo(404);
      assertThat(second.errorCode()).isEqualTo(first.errorCode());
      assertThat(second.getMessage()).isEqualTo(first.getMessage());
    }
    assertThat(saved()).isEqualTo(before);
    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_log where result = '거부' and target_id = ?::uuid",
                foreign))
        .isZero();
  }

  @Test
  void 행위를_정할_수_없거나_섞인_쓰기는_422이고_실행하지_않는다() throws Exception {
    String myWork = humanCreate(work("내 작업", 1));
    long before = saved();
    Map<String, Object> bare = Map.of("op", "만들기", "client_key", "k1", "field_values", Map.of());
    Map<String, Object> unknown = new java.util.LinkedHashMap<>(req("모르는 종류", 1));
    unknown.put("kind", "없는 종류");
    List<Map.Entry<String, Map<String, Object>>> calls =
        List.of(
            Map.entry("records_batch", Map.of("items", List.of(bare, batchItem("k2", "새 요구", 2)))),
            Map.entry(
                "records_batch",
                Map.of("items", List.of(batchItem("k1", "새 요구", 1), editItem("k2", myWork, 1)))),
            Map.entry("record_create", unknown));
    int n = 0;
    for (var call : calls) {
      assertThat(refused(call.getKey(), "act-" + n++, call.getValue()).errorCode().status().value())
          .isEqualTo(422);
    }
    assertThat(saved()).isEqualTo(before);
  }

  @Test
  void 고치기_건에_다른_종류를_끼워도_가리킨_기록의_행위로_판정한다() throws Exception {
    String myWork = humanCreate(work("내 작업", 1));
    Map<String, Object> item = new java.util.LinkedHashMap<>(editItem("k1", myWork, 1));
    item.put("kind", "요구");
    item.put("title", "내 작업");
    item.put("field_values", work("내 작업", 1).get("field_values"));
    preview(writer, "records_batch", Map.of("items", List.of(item)));
    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_log where tool = 'records_batch'"
                    + " and action_id = 'P-TASK'"))
        .isOne();
    // 기록의 행위가 에이전트에 닫혀 있으면, 열린 행위의 종류를 끼워도 거절한다
    Seeds.run(postgres, "update mlaa.action set mcp_ok = false where id = 'P-TASK'");
    assertThat(refused("records_batch", "kind-closed", Map.of("items", List.of(item))).errorCode())
        .isEqualTo(dev.mlaa.global.common.ErrorCode.ACTION_NOT_PERMITTED);
    assertThat(human(myWork).path("version").asInt()).isOne();
  }

  // ------------------------------------------------------------------ 끝점

  @Autowired org.springframework.context.ApplicationContext context;

  @Test
  void 끝점_설정이_꺼져_있으면_경로가_등록되지_않는다() throws Exception {
    // 끝점 빈이 없고, 그 주소로 보낸 요청은 어떤 응답도 성공하지 못한다(보안 사슬이 먼저 막으면 403, 없으면 404)
    assertThat(context.containsBean("mcpRoutes")).isFalse();
    int code =
        mvc.perform(
                post("/api/mcp/p/" + project)
                    .with(
                        org.springframework.security.test.web.servlet.request
                            .SecurityMockMvcRequestPostProcessors.csrf())
                    .cookie(admin)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM)
                    .content("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}"))
            .andReturn()
            .getResponse()
            .getStatus();
    assertThat(code).isIn(403, 404);
  }
}
