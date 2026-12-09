package dev.mlaa.foundation.changerequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.foundation.changerequest.api.ChangeRequests;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos;
import dev.mlaa.foundation.records.api.RecordWrites;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.json.JsonMapper;

/** 출처 · 연결 칸 — 프로젝트 연결 주체가 공개 면으로 쓴 것은 MCP와 그 연결로, 사람 세션이 쓴 것은 웹과 빈 연결로 남는다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ConnectionOriginIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired RecordWrites records;
  @Autowired ChangeRequests changeRequests;

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final UUID CONNECTION = UUID.fromString("00000000-0000-7000-8000-0000000000e1");

  private PasskeyFlows flows;
  private Cookie admin;
  private UUID project;
  private String area;
  private CurrentAccount agent;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        UUID.fromString(
            flows
                .body(
                    mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"연결 프로젝트\"}", admin))
                        .andExpect(status().isCreated()))
                .path("id")
                .asString());
    area = flows.functionArea(admin, project.toString());
    agent = connectionFor("admin@example.test");
  }

  /** 그 메일의 업무 계정을 책임 계정으로 하는 연결 주체 */
  private CurrentAccount connectionFor(String email) throws Exception {
    String account =
        flows
            .body(
                mvc.perform(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                            "/api/v1/me")
                        .cookie(admin)))
            .path("id")
            .asString();
    try (var db = DbAccounts.connectAsAdmin(postgres);
        var statement =
            db.prepareStatement(
                "select a.org_id, l.id, l.mem_id, a.kind from mlaa.account a join mlaa.account_link l"
                    + " on l.org_id = a.org_id and l.acc_id = a.id and l.unlinked_at is null"
                    + " where a.id = ?::uuid")) {
      statement.setString(1, account);
      try (var row = statement.executeQuery()) {
        assertThat(row.next()).as(email).isTrue();
        return CurrentAccount.projectConnection(
            UUID.fromString(account),
            row.getObject(1, UUID.class),
            row.getObject(2, UUID.class),
            row.getObject(3, UUID.class),
            CONNECTION,
            row.getString(4));
      }
    }
  }

  private String requirement(String title) {
    return """
    {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보","req.group":"%s",
     "req.order":1}}
    """
        .formatted(title, area);
  }

  private UUID createByPerson(String title) throws Exception {
    return UUID.fromString(
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records", requirement(title), admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString());
  }

  /** 그 표에서 조건에 맞는 줄 가운데 출처와 연결이 기대와 같은 줄 수 */
  private long rows(String table, String where, String origin, UUID connection) throws Exception {
    return Seeds.count(
        postgres,
        "select count(*) from mlaa.%s where %s and origin = '%s' and conn_id %s"
            .formatted(
                table, where, origin, connection == null ? "is null" : "= '" + connection + "'"));
  }

  @Test
  void 연결_주체가_만든_기록_버전은_출처_MCP와_그_연결을_남긴다() throws Exception {
    UUID byAgent =
        records
            .create(
                agent,
                project,
                JSON.readValue(requirement("에이전트가 올린 요구"), RecordCreate.class),
                null)
            .id();
    UUID byPerson = createByPerson("사람이 올린 요구");

    assertThat(rows("record_version", "rec_id = '" + byAgent + "'", "MCP", CONNECTION)).isOne();
    assertThat(rows("record_version", "rec_id = '" + byPerson + "'", "웹", null)).isOne();
  }

  @Test
  void 연결_주체가_올린_변경_요청은_출처_MCP와_그_연결을_남긴다() throws Exception {
    UUID record = createByPerson("고칠 요구");
    String body =
        """
        {"reason":"문구를 다듬는다","targets":[{"target_id":"%s","seen_ver":1,
         "changes":[{"path":{"field":"title"},"new_value":"%s"}]}]}
        """;

    UUID byAgent =
        changeRequests
            .create(
                agent,
                project,
                JSON.readValue(body.formatted(record, "에이전트의 제안"), ChangeRequestDtos.Create.class),
                null)
            .id();
    UUID byPerson =
        UUID.fromString(
            flows
                .body(
                    mvc.perform(
                            flows.write(
                                "/api/v1/projects/" + project + "/change-requests",
                                body.formatted(record, "사람의 제안"),
                                admin))
                        .andExpect(status().isCreated()))
                .path("id")
                .asString());

    assertThat(rows("change_request", "id = '" + byAgent + "'", "MCP", CONNECTION)).isOne();
    assertThat(rows("change_request", "id = '" + byPerson + "'", "웹", null)).isOne();
    assertThat(
            changeRequests
                .list(
                    agent,
                    project,
                    new ChangeRequests.ListQuery(
                        null, null, null, null, List.of(), null, null, 1, 20))
                .total())
        .isEqualTo(2);
  }
}
