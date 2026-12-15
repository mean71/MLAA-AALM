package dev.mlaa.agent.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.agent.policy.AgentRejection;
import dev.mlaa.foundation.audit.toolcall.ToolCallLog;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.BiFunction;
import java.util.function.Function;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 에이전트 관문 — 도구는 시험 대역으로 두고 관문이 지키는 것(프로젝트 고정 · 행위 허용 · 접근 기록 · 한도)을 본다. */
@SpringBootTest(
    properties = {
      "mlaa.agent.per-connection=4",
      "mlaa.agent.per-organization=100",
      "mlaa.agent.heavy-per-connection=2",
      "mlaa.agent.concurrent-per-connection=1",
      "mlaa.agent.concurrent-total=2",
      "mlaa.agent.statement-timeout=300ms"
    })
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class, AgentGatewayIntegrationTests.Tools.class})
class AgentGatewayIntegrationTests {

  /** 도구 대역 */
  static final class Fake implements ToolDefinition {
    private final String name;
    private final String action;
    private final boolean writes;
    private final boolean heavy;
    private final Function<ToolCall, UUID> record;
    private final BiFunction<AgentConnection, ToolCall, ToolResult> run;

    Fake(
        String name,
        String action,
        boolean writes,
        boolean heavy,
        Function<ToolCall, UUID> record,
        BiFunction<AgentConnection, ToolCall, ToolResult> run) {
      this.name = name;
      this.action = action;
      this.writes = writes;
      this.heavy = heavy;
      this.record = record;
      this.run = run;
    }

    @Override
    public String name() {
      return name;
    }

    @Override
    public List<String> actions() {
      return List.of(action);
    }

    @Override
    public String action(ToolCall call) {
      return action;
    }

    @Override
    public boolean writes() {
      return writes;
    }

    @Override
    public boolean heavy() {
      return heavy;
    }

    @Override
    public List<UUID> records(ToolCall call) {
      UUID id = record.apply(call);
      return id == null ? List.of() : List.of(id);
    }

    @Override
    public ToolResult run(AgentConnection connection, ToolCall call) {
      return run.apply(connection, call);
    }
  }

  /** 막힌 도구가 들어왔다 · 풀어 준다 */
  static volatile CountDownLatch entered = new CountDownLatch(0);

  static volatile CountDownLatch release = new CountDownLatch(0);

  @TestConfiguration
  static class Tools {
    private static UUID id(ToolCall call, String key) {
      Object value = call.arguments().get(key);
      return value == null ? null : UUID.fromString(value.toString());
    }

    @Bean
    ToolDefinition readRecord() {
      return new Fake(
          "read_record",
          "P-VIEW-CONTENT",
          false,
          false,
          call -> id(call, "record_id"),
          (c, call) -> ToolResult.of(Map.of("ok", true), id(call, "record_id"), 1));
    }

    @Bean
    ToolDefinition listRecords() {
      return new Fake(
          "list_records",
          "P-VIEW-CONTENT",
          false,
          true,
          call -> null,
          (c, call) -> {
            List<ToolCallLog.Target> rows = new ArrayList<>();
            for (Object id : (List<?>) call.arguments().get("ids")) {
              rows.add(new ToolCallLog.Target(UUID.fromString(id.toString()), 1));
            }
            return ToolResult.list(Map.of("count", rows.size()), rows);
          });
    }

    @Bean
    ToolDefinition writeReq(JdbcTemplate jdbc) {
      return new Fake(
          "write_req",
          "P-REQ",
          true,
          false,
          call -> null,
          (c, call) -> {
            jdbc.update(
                "update mlaa.project set name = name || '!' where id = ?::uuid",
                call.arguments().get("project").toString());
            return ToolResult.of(Map.of("ok", true));
          });
    }

    @Bean
    ToolDefinition designWrite(JdbcTemplate jdbc) {
      return new Fake(
          "design_write",
          "P-ARCH-WRITE",
          true,
          false,
          call -> null,
          (c, call) -> {
            jdbc.update(
                "update mlaa.project set name = name || '?' where id = ?::uuid",
                call.arguments().get("project").toString());
            return ToolResult.of(Map.of("ok", true));
          });
    }

    @Bean
    ToolDefinition slowRead() {
      return new Fake(
          "slow_read",
          "P-VIEW-CONTENT",
          false,
          false,
          call -> null,
          (c, call) -> {
            entered.countDown();
            try {
              release.await(20, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
            }
            return ToolResult.of(Map.of("ok", true));
          });
    }

    @Bean
    ToolDefinition sleepRead(JdbcTemplate jdbc) {
      return new Fake(
          "sleep_read",
          "P-VIEW-CONTENT",
          false,
          false,
          call -> null,
          (c, call) -> {
            jdbc.queryForObject("select pg_sleep(2)::text", String.class);
            return ToolResult.of(Map.of("ok", true));
          });
    }

    @Bean
    ToolDefinition failTool() {
      return new Fake(
          "fail_tool",
          "P-VIEW-CONTENT",
          false,
          false,
          call -> null,
          (c, call) -> {
            throw new IllegalStateException("도구가 실패함");
          });
    }
  }

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired AgentGateway gateway;
  @Autowired JdbcTemplate jdbc;
  @Autowired PlatformTransactionManager transactions;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie other;
  private String project;
  private String project2;
  private UUID record1;
  private UUID record2;
  private UUID otherRecord;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    other = flows.workSession(owner, "other@example.test", Seeds.MEMBER_ROLE);
    project = newProject("첫 프로젝트");
    project2 = newProject("둘째 프로젝트");
    record1 = UUID.fromString(flows.functionArea(admin, project));
    record2 = UUID.fromString(flows.functionArea(admin, project));
    otherRecord = UUID.fromString(flows.functionArea(admin, project2));
    grantProjectRole(other, Seeds.PROJECT_MEMBER_ROLE);
  }

  @AfterEach
  void unblock() {
    release.countDown();
  }

  private String newProject(String name) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"" + name + "\"}", admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private String accountId(Cookie session) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString();
  }

  private void grantProjectRole(Cookie target, UUID role) throws Exception {
    flows.body(
        mvc.perform(
                flows.write(
                    "/api/v1/org/role-grants",
                    flows.grantWithApproval(
                        """
                        {"subject_id":"%s","role_id":"%s","role_ver":1,"scope_kind":"프로젝트","scope_prj_id":"%s"}
                        """
                            .formatted(accountId(target), role, project),
                        owner),
                    owner))
            .andExpect(status().isCreated()));
  }

  /** 세션 주인의 책임 계정으로 일하는 프로젝트 연결 */
  private AgentConnection connection(Cookie session, String projectId, boolean write)
      throws Exception {
    UUID account = UUID.fromString(accountId(session));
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

  private static ToolCall call(String tool, Map<String, Object> arguments) {
    return new ToolCall(tool, null, null, arguments);
  }

  private static ToolCall confirm(String tool, Map<String, Object> arguments) {
    return new ToolCall(tool, null, ToolCall.Mode.CONFIRM, arguments);
  }

  private List<String> rows(AgentConnection c) throws Exception {
    List<String> rows = new ArrayList<>();
    try (Connection db = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            db.prepareStatement(
                "select tool || '|' || action_id || '|' || result || '|' || coalesce(target_id::text, '-')"
                    + " || '|' || coalesce(target_ver::text, '-') from mlaa.agent_access_log"
                    + " where conn_id = ? order by at, id")) {
      statement.setObject(1, c.connectionId());
      try (ResultSet row = statement.executeQuery()) {
        while (row.next()) {
          rows.add(row.getString(1));
        }
      }
    }
    return rows;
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

  private long deniedAudits(AgentConnection c) throws Exception {
    return scalar(
        "select count(*) from mlaa.audit_log where conn_id = ? and decision = '거부'",
        c.connectionId());
  }

  private String projectName(String id) throws Exception {
    try (Connection db = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            db.prepareStatement("select name from mlaa.project where id = ?::uuid")) {
      statement.setString(1, id);
      try (ResultSet row = statement.executeQuery()) {
        assertThat(row.next()).isTrue();
        return row.getString(1);
      }
    }
  }

  @Test
  void 다른_프로젝트의_기록과_없는_기록은_똑같이_못_찾음으로_거절한다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    MlaaException foreign =
        rejected(c, call("read_record", Map.of("record_id", otherRecord.toString())));
    MlaaException missing =
        rejected(c, call("read_record", Map.of("record_id", UUID.randomUUID().toString())));

    assertThat(foreign.errorCode()).isEqualTo(ErrorCode.NOT_VISIBLE);
    assertThat(missing.errorCode()).isEqualTo(foreign.errorCode());
    assertThat(missing.detail()).isEqualTo(foreign.detail());
    assertThat(missing.getMessage()).isEqualTo(foreign.getMessage());
    assertThat(rows(c))
        .containsExactly("read_record|P-VIEW-CONTENT|거부|-|-", "read_record|P-VIEW-CONTENT|거부|-|-");
    assertThat(deniedAudits(c)).isEqualTo(2);
  }

  @Test
  void 에이전트_칸이_거짓인_행위는_거절하고_거부를_남긴다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    MlaaException e = rejected(c, confirm("design_write", Map.of("project", project)));

    assertThat(e.errorCode()).isEqualTo(ErrorCode.ACTION_NOT_PERMITTED);
    assertThat(rows(c)).containsExactly("design_write|P-ARCH-WRITE|거부|-|-");
    assertThat(deniedAudits(c)).isEqualTo(1);
    assertThat(projectName(project)).isEqualTo("첫 프로젝트");
  }

  @Test
  void 책임_계정에_권한이_없으면_권한_버전이_바뀜으로_거절하고_지금_판을_알린다() throws Exception {
    AgentConnection c = connection(other, project2, false);

    MlaaException e = rejected(c, call("read_record", Map.of("record_id", otherRecord.toString())));

    assertThat(e.errorCode()).isEqualTo(ErrorCode.ACTION_NOT_PERMITTED);
    assertThat(e.detail())
        .contains("권한 버전이 바뀜")
        .contains("도구 목록을 다시 받으세요")
        .containsPattern("권한 판 \\d+");
    assertThat(gateway.tools(c).tools()).isEmpty();
    assertThat(rows(c)).containsExactly("read_record|P-VIEW-CONTENT|거부|-|-");
    assertThat(deniedAudits(c)).isEqualTo(1);
  }

  @Test
  void 도구_목록은_지금_부를_수_있는_도구만_권한_판과_함께_준다() throws Exception {
    AgentGateway.ToolList writable = gateway.tools(connection(admin, project, true));
    AgentGateway.ToolList readOnly = gateway.tools(connection(admin, project, false));

    assertThat(writable.tools())
        .contains("read_record", "list_records", "write_req")
        .doesNotContain("design_write");
    assertThat(readOnly.tools())
        .contains("read_record")
        .doesNotContain("write_req", "design_write");
    assertThat(writable.sourceVersion()).isNotNull();
  }

  @Test
  void 읽기_전용_연결은_쓰기를_거절한다() throws Exception {
    AgentConnection c = connection(admin, project, false);

    MlaaException e = rejected(c, confirm("write_req", Map.of("project", project)));

    assertThat(e.errorCode()).isEqualTo(ErrorCode.ACTION_NOT_PERMITTED);
    assertThat(e.detail()).contains("읽기만");
    assertThat(rows(c)).containsExactly("write_req|P-REQ|거부|-|-");
    assertThat(projectName(project)).isEqualTo("첫 프로젝트");
  }

  @Test
  void 하나짜리_조회는_대상과_버전을_접근_기록에_남긴다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    gateway.call(c, call("read_record", Map.of("record_id", record1.toString())));

    assertThat(rows(c)).containsExactly("read_record|P-VIEW-CONTENT|허용|" + record1 + "|1");
  }

  @Test
  void 목록_호출은_돌려준_기록마다_한_줄을_남기고_접근_기록에는_대상이_없다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    gateway.call(
        c, call("list_records", Map.of("ids", List.of(record1.toString(), record2.toString()))));

    assertThat(rows(c)).containsExactly("list_records|P-VIEW-CONTENT|허용|-|-");
    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_target t join mlaa.agent_access_log l"
                    + " on l.org_id = t.org_id and l.id = t.id where l.conn_id = ?",
                c.connectionId()))
        .isEqualTo(2);
    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_target t join mlaa.agent_access_log l"
                    + " on l.org_id = t.org_id and l.id = t.id where l.conn_id = ?"
                    + " and t.rec_id in (?, ?) and t.ver = 1",
                c.connectionId(),
                record1,
                record2))
        .isEqualTo(2);
  }

  @Test
  void 접근_기록에는_본문_토큰_검색어_원문이_남지_않는다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    gateway.call(
        c,
        call(
            "read_record", Map.of("record_id", record1.toString(), "q", "비밀검색어", "token", "토큰원문")));

    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_log where conn_id = ?"
                    + " and (row_to_json(agent_access_log)::text like '%비밀검색어%'"
                    + " or row_to_json(agent_access_log)::text like '%토큰원문%')",
                c.connectionId()))
        .isZero();
  }

  @Test
  void 요청_ID가_없으면_서버가_만들고_201자는_거절한다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    gateway.call(c, call("read_record", Map.of("record_id", record1.toString())));
    assertThat(
            scalar(
                "select count(*) from mlaa.agent_access_log where conn_id = ? and char_length(rq) >= 1",
                c.connectionId()))
        .isEqualTo(1);

    MlaaException e =
        rejected(
            c,
            new ToolCall(
                "read_record", "x".repeat(201), null, Map.of("record_id", record1.toString())));
    assertThat(e.errorCode()).isEqualTo(ErrorCode.SCHEMA_VIOLATION);
    assertThat(rows(c)).hasSize(1);
  }

  @Test
  void 미리보기는_저장_없이_한_줄만_남기고_확정은_저장한다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    gateway.call(c, call("write_req", Map.of("project", project)));

    assertThat(projectName(project)).isEqualTo("첫 프로젝트");
    assertThat(rows(c)).containsExactly("write_req|P-REQ|미리보기|-|-");

    gateway.call(c, confirm("write_req", Map.of("project", project)));

    assertThat(projectName(project)).isEqualTo("첫 프로젝트!");
    assertThat(rows(c)).containsExactly("write_req|P-REQ|미리보기|-|-", "write_req|P-REQ|허용|-|-");
  }

  @Test
  void 권한_없는_미리보기는_거부_한_줄과_감사_한_줄만_남기고_바뀌지_않는다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    rejected(c, call("design_write", Map.of("project", project)));

    assertThat(rows(c)).containsExactly("design_write|P-ARCH-WRITE|거부|-|-");
    assertThat(deniedAudits(c)).isEqualTo(1);
    assertThat(projectName(project)).isEqualTo("첫 프로젝트");
  }

  @Test
  void 도구가_실패하면_실패_한_줄을_남기고_예외를_그대로_던진다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    assertThatThrownBy(() -> gateway.call(c, call("fail_tool", Map.of())))
        .isInstanceOf(IllegalStateException.class);

    assertThat(rows(c)).containsExactly("fail_tool|P-VIEW-CONTENT|실패|-|-");
  }

  @Test
  void 도구의_DB_문이_시간_상한을_넘으면_DB가_멈추고_실패_한_줄을_남기며_다음_트랜잭션에는_남지_않는다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    Throwable thrown = catchThrowable(() -> gateway.call(c, call("sleep_read", Map.of())));

    assertThat(sqlStates(thrown)).contains("57014");
    assertThat(rows(c)).containsExactly("sleep_read|P-VIEW-CONTENT|실패|-|-");
    // 상한은 그 트랜잭션에만 — 같은 연결 풀의 다음 트랜잭션(사람 요청)은 오래 걸리는 문도 끝까지 돈다
    String slept =
        new TransactionTemplate(transactions)
            .execute(status -> jdbc.queryForObject("select pg_sleep(0.6)::text", String.class));
    assertThat(slept).isNotNull();
  }

  private static List<String> sqlStates(Throwable e) {
    List<String> states = new java.util.ArrayList<>();
    for (Throwable t = e; t != null; t = t.getCause()) {
      if (t instanceof java.sql.SQLException sql) {
        states.add(sql.getSQLState());
      }
    }
    return states;
  }

  @Test
  void 알_수_없는_도구는_입력_오류로_거절한다() throws Exception {
    AgentConnection c = connection(admin, project, true);

    MlaaException e = rejected(c, call("없는_도구", Map.of()));

    assertThat(e.errorCode()).isEqualTo(ErrorCode.SCHEMA_VIOLATION);
  }

  @Test
  void 한도에_닿으면_다시_할_때와_남은_수를_알리고_거부를_남기며_거부는_한도에_세지_않는다() throws Exception {
    AgentConnection c = connection(admin, project, true);
    for (int i = 0; i < 4; i++) {
      gateway.call(c, call("read_record", Map.of("record_id", record1.toString())));
    }

    for (int i = 0; i < 3; i++) {
      assertThatThrownBy(
              () -> gateway.call(c, call("read_record", Map.of("record_id", record1.toString()))))
          .isInstanceOfSatisfying(
              AgentRejection.class,
              e -> {
                assertThat(e.errorCode()).isEqualTo(ErrorCode.RATE_LIMITED);
                assertThat(e.retryAfterSeconds()).isBetween(1L, 60L);
                assertThat(e.remaining()).isZero();
              });
    }

    assertThat(rows(c).stream().filter(r -> r.contains("|허용|"))).hasSize(4);
    assertThat(rows(c).stream().filter(r -> r.contains("|거부|"))).hasSize(3);
    // 사람의 요청은 이 한도와 상관없이 그대로 된다
    mvc.perform(get("/api/v1/me").cookie(admin)).andExpect(status().isOk());
  }

  @Test
  void 무거운_도구는_연결별_무거운_한도를_따로_본다() throws Exception {
    AgentConnection c = connection(admin, project, true);
    ToolCall list = call("list_records", Map.of("ids", List.of(record1.toString())));
    gateway.call(c, list);
    gateway.call(c, list);

    assertThatThrownBy(() -> gateway.call(c, list)).isInstanceOf(AgentRejection.class);
    gateway.call(c, call("read_record", Map.of("record_id", record1.toString())));
  }

  @Test
  void 한_연결이_동시에_하나_넘게_부르면_기다리지_않고_거절한다() throws Exception {
    AgentConnection c = connection(admin, project, true);
    entered = new CountDownLatch(1);
    release = new CountDownLatch(1);
    ExecutorService pool = Executors.newSingleThreadExecutor();
    try {
      Future<ToolResult> first = pool.submit(() -> gateway.call(c, call("slow_read", Map.of())));
      assertThat(entered.await(20, TimeUnit.SECONDS)).isTrue();

      assertThatThrownBy(() -> gateway.call(c, call("slow_read", Map.of())))
          .isInstanceOfSatisfying(
              AgentRejection.class, e -> assertThat(e.retryAfterSeconds()).isEqualTo(1));

      release.countDown();
      first.get(20, TimeUnit.SECONDS);
      gateway.call(c, call("read_record", Map.of("record_id", record1.toString())));
      assertThat(rows(c).stream().filter(r -> r.contains("|거부|"))).hasSize(1);
    } finally {
      release.countDown();
      pool.shutdownNow();
    }
  }

  @Test
  void 서버_전체_동시_상한을_넘으면_연결이_달라도_거절한다() throws Exception {
    AgentConnection a = connection(admin, project, true);
    AgentConnection b = connection(admin, project, true);
    AgentConnection third = connection(admin, project, true);
    entered = new CountDownLatch(2);
    release = new CountDownLatch(1);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Future<ToolResult> f1 = pool.submit(() -> gateway.call(a, call("slow_read", Map.of())));
      Future<ToolResult> f2 = pool.submit(() -> gateway.call(b, call("slow_read", Map.of())));
      assertThat(entered.await(20, TimeUnit.SECONDS)).isTrue();

      assertThatThrownBy(() -> gateway.call(third, call("slow_read", Map.of())))
          .isInstanceOf(AgentRejection.class);
      assertThat(rows(third)).containsExactly("slow_read|P-VIEW-CONTENT|거부|-|-");

      release.countDown();
      f1.get(20, TimeUnit.SECONDS);
      f2.get(20, TimeUnit.SECONDS);
    } finally {
      release.countDown();
      pool.shutdownNow();
    }
  }

  private MlaaException rejected(AgentConnection c, ToolCall call) {
    Throwable thrown = null;
    try {
      gateway.call(c, call);
    } catch (RuntimeException e) {
      thrown = e;
    }
    assertThat(thrown).isInstanceOf(MlaaException.class);
    return (MlaaException) thrown;
  }
}
