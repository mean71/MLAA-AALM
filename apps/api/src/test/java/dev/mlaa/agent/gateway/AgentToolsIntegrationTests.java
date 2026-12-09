package dev.mlaa.agent.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import java.util.Map;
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
import tools.jackson.databind.json.JsonMapper;

/** 에이전트 도구 — 사람 길과 같은 서비스를 부르는지(같은 입력 → 같은 업무 결과), 미리보기 · 확정 · 거절. */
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
  private Cookie admin;
  private String project;
  private String project2;
  private AgentConnection writer;
  private AgentConnection reader;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project = newProject("첫 프로젝트");
    project2 = newProject("둘째 프로젝트");
    writer = connection(project, true);
    reader = connection(project, false);
  }

  private String newProject(String name) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private AgentConnection connection(String projectId, boolean write) throws Exception {
    UUID account =
        UUID.fromString(
            flows.body(mvc.perform(get("/api/v1/me").cookie(admin))).path("id").asString());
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
                UUID.randomUUID(),
                "작업");
        return new AgentConnection(current, UUID.fromString(projectId), write);
      }
    }
  }

  private static Map<String, Object> area(String title) {
    return Map.of("kind", "요구사항 문서", "title", title, "field_values", Map.of("rg.status", "후보"));
  }

  private ToolResult confirm(
      AgentConnection c, String tool, String requestId, Map<String, Object> args) {
    return gateway.call(c, new ToolCall(tool, requestId, ToolCall.Mode.CONFIRM, args));
  }

  private JsonNode human(String id) throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/records/" + id).cookie(admin)).andExpect(status().isOk()));
  }

  private int count(String projectId) throws Exception {
    return flows
        .body(
            mvc.perform(
                    get("/api/v1/projects/" + projectId + "/records?kind=요구사항 문서").cookie(admin))
                .andExpect(status().isOk()))
        .path("items")
        .size();
  }

  private static String idOf(ToolResult result) {
    return JSON.valueToTree(result.body()).path("id").asString();
  }

  @Test
  void 같은_입력이면_사람_길과_도구_길의_업무_결과가_같다() throws Exception {
    String viaHuman = flows.functionArea(admin, project);
    ToolResult viaTool = confirm(writer, "record_create", "eq-1", area("로그인"));
    JsonNode a = human(viaHuman);
    JsonNode b = human(idOf(viaTool));
    // 번호(rg.no)는 만든 차례로 매겨지므로 같은 칸만 본다
    ((tools.jackson.databind.node.ObjectNode) a.path("field_values")).remove("rg.no");
    ((tools.jackson.databind.node.ObjectNode) b.path("field_values")).remove("rg.no");
    for (String key : new String[] {"kind", "title", "version", "field_values"}) {
      assertThat(b.path(key)).as(key).isEqualTo(a.path(key));
    }
    assertThat(viaTool.targetVersion()).isEqualTo(a.path("version").asInt());
  }

  @Test
  void 미리보기는_저장하지_않고_확정만_저장한다() throws Exception {
    int before = count(project);
    ToolResult preview =
        gateway.call(writer, new ToolCall("record_create", null, null, area("미리보기")));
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
  void 쓰기를_허용하지_않은_연결은_쓰기_도구를_부를_수_없다() {
    assertThatThrownBy(() -> confirm(reader, "record_create", "ro-1", area("거절")))
        .isInstanceOf(MlaaException.class)
        .hasMessageContaining("읽기만");
    assertThat(gateway.tools(reader).tools()).doesNotContain("record_create");
    assertThat(gateway.tools(writer).tools()).contains("record_create", "record_get");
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
    assertThatThrownBy(() ->
            gateway.call(
                writer, new ToolCall("record_get", null, null, Map.of("record_id", foreign))))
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
}
