package dev.mlaa.foundation.records;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.datasource.DataSourceUtils;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 같은 기록에 두 쓰기가 겹칠 때 — 먼저 온 요청을 본 처리 뒤 커밋 전(허용 감사 자리)에 세워 두고, 다른 요청이 그 기록의 잠금을 기다리게 한 뒤 놓는다. 판정은 잠근
 * 뒤 다시 읽은 값으로 해야 한다. 기다림은 세워 둔 요청의 DB 연결 번호(PID)가 막고 있는 연결이 있는지로 본다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RecordWriteRaceIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired PlatformTransactionManager transactions;
  @Autowired DataSource dataSource;
  @MockitoSpyBean AuditLog audit;

  private final ExecutorService pool = Executors.newFixedThreadPool(2);
  private static final ThreadLocal<Hold> HOLDING = new ThreadLocal<>();
  private PasskeyFlows flows;
  private Cookie admin;
  private String project;
  private String area;

  /** 세워 둘 요청 하나 — 본 처리를 마치고 커밋하기 전에 선다 */
  private static final class Hold {
    final CountDownLatch reached = new CountDownLatch(1);
    final CountDownLatch release = new CountDownLatch(1);
    volatile int pid;
  }

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "겹침 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"겹침 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    area = flows.functionArea(admin, project);
    // 허용 감사는 본 처리와 같은 트랜잭션이다 — 세울 요청의 스레드에서만 그 자리에 선다
    new TransactionTemplate(transactions)
        .executeWithoutResult(status ->
            doAnswer(
                    invocation -> {
                      invocation.callRealMethod();
                      Hold hold = HOLDING.get();
                      if (hold != null && hold.reached.getCount() > 0) {
                        hold.pid = backendPid();
                        hold.reached.countDown();
                        hold.release.await(30, TimeUnit.SECONDS);
                      }
                      return null;
                    })
                .when(audit)
                .allowed(any(AuditActor.class), any(AuditEntry.class)));
  }

  @AfterEach
  void stop() {
    pool.shutdownNow();
  }

  // ---------------------------------------------------------------- 도우미

  /** 지금 트랜잭션이 쓰는 DB 연결의 번호 */
  private int backendPid() throws Exception {
    Connection connection = DataSourceUtils.getConnection(dataSource);
    try (Statement statement = connection.createStatement();
        ResultSet row = statement.executeQuery("select pg_backend_pid()")) {
      row.next();
      return row.getInt(1);
    } finally {
      DataSourceUtils.releaseConnection(connection, dataSource);
    }
  }

  /** 요청을 다른 스레드에서 보내고, 본 처리 뒤 커밋 전에 세운다 */
  private Future<MockHttpServletResponse> held(Hold hold, Callable<MockHttpServletResponse> call)
      throws Exception {
    Future<MockHttpServletResponse> future =
        pool.submit(() -> {
          HOLDING.set(hold);
          try {
            return call.call();
          } finally {
            HOLDING.remove();
          }
        });
    assertThat(hold.reached.await(30, TimeUnit.SECONDS)).as("먼저 온 요청이 커밋 앞에 섬").isTrue();
    return future;
  }

  /** 뒤에 온 요청이 세워 둔 요청의 잠금을 기다리면 true, 기다리지 않고 끝나면 false */
  private boolean waitsOn(Hold hold, Future<?> later) throws Exception {
    for (int i = 0; i < 200; i++) {
      if (later.isDone()) {
        return false;
      }
      if (count(
              "select count(*) from pg_stat_activity where datname = current_database()"
                  + " and wait_event_type = 'Lock' and "
                  + hold.pid
                  + " = any(pg_blocking_pids(pid))")
          > 0) {
        return true;
      }
      Thread.sleep(50);
    }
    return false;
  }

  private String requirement(String title) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1}}
                        """
                            .formatted(title, area),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private int latest(String record) throws Exception {
    return (int) count("select max(ver) from mlaa.record_version where rec_id = '" + record + "'");
  }

  private boolean trashed(String record) throws Exception {
    return count(
            "select count(*) from mlaa.record where id = '"
                + record
                + "' and trashed_at is not null")
        == 1;
  }

  private MockHttpServletResponse edit(String record, int base, String title) throws Exception {
    return mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                "{\"base_version\":%d,\"title\":\"%s\"}".formatted(base, title),
                admin))
        .andReturn()
        .getResponse();
  }

  private MockHttpServletResponse remove(String record, int base) throws Exception {
    return mvc.perform(
            flows.write(
                "/api/v1/records/" + record + "/delete",
                "{\"base_version\":%d}".formatted(base),
                admin))
        .andReturn()
        .getResponse();
  }

  private MockHttpServletResponse restore(String record, int base) throws Exception {
    return mvc.perform(
            flows.write(
                "/api/v1/records/" + record + "/restore",
                "{\"base_version\":%d}".formatted(base),
                admin))
        .andReturn()
        .getResponse();
  }

  private MockHttpServletResponse revert(String record, int base, int to) throws Exception {
    return mvc.perform(
            flows.write(
                "/api/v1/records/" + record + "/revert",
                "{\"base_version\":%d,\"to_version\":%d}".formatted(base, to),
                admin))
        .andReturn()
        .getResponse();
  }

  // ---------------------------------------------------------------- 시험

  @Test
  @DisplayName("[0023 11-3] 휴지통에 넣는 중에 고친 기록은 새 버전을 쌓지 않는다")
  void 휴지통에_넣는_중에_고치기() throws Exception {
    String record = requirement("넣을 요구");
    Hold hold = new Hold();
    Future<MockHttpServletResponse> removing = held(hold, () -> remove(record, 1));
    Future<MockHttpServletResponse> editing = pool.submit(() -> edit(record, 1, "고친 제목"));
    boolean waited = waitsOn(hold, editing);
    hold.release.countDown();
    MockHttpServletResponse removed = removing.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse edited = editing.get(30, TimeUnit.SECONDS);

    assertThat(removed.getStatus()).as(removed.getContentAsString()).isEqualTo(200);
    assertThat(waited).as("고치기가 휴지통 넣기의 잠금을 기다림").isTrue();
    assertThat(edited.getStatus()).as(edited.getContentAsString()).isEqualTo(422);
    assertThat(edited.getContentAsString()).contains("휴지통에 있는 기록은 고치지 못합니다");
    assertThat(latest(record)).isEqualTo(1);
    assertThat(trashed(record)).isTrue();
  }

  @Test
  @DisplayName("[0023 11-3] 휴지통에 넣는 중에 되돌린 기록은 새 버전을 쌓지 않는다")
  void 휴지통에_넣는_중에_되돌리기() throws Exception {
    String record = requirement("넣을 요구");
    assertThat(edit(record, 1, "둘째 판").getStatus()).isEqualTo(200);
    Hold hold = new Hold();
    Future<MockHttpServletResponse> removing = held(hold, () -> remove(record, 2));
    Future<MockHttpServletResponse> reverting = pool.submit(() -> revert(record, 2, 1));
    boolean waited = waitsOn(hold, reverting);
    hold.release.countDown();
    MockHttpServletResponse removed = removing.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse reverted = reverting.get(30, TimeUnit.SECONDS);

    assertThat(removed.getStatus()).as(removed.getContentAsString()).isEqualTo(200);
    assertThat(waited).as("되돌리기가 휴지통 넣기의 잠금을 기다림").isTrue();
    assertThat(reverted.getStatus()).as(reverted.getContentAsString()).isEqualTo(422);
    assertThat(reverted.getContentAsString()).contains("휴지통에 있는 기록은 되돌리지 못합니다");
    assertThat(latest(record)).isEqualTo(2);
    assertThat(trashed(record)).isTrue();
  }

  @Test
  @DisplayName("[0023 11-6] 휴지통에서 꺼내는 중에 고친 기록은 꺼낸 뒤 값으로 저장한다")
  void 휴지통에서_꺼내는_중에_고치기() throws Exception {
    String record = requirement("꺼낼 요구");
    assertThat(remove(record, 1).getStatus()).isEqualTo(200);
    Hold hold = new Hold();
    Future<MockHttpServletResponse> restoring = held(hold, () -> restore(record, 1));
    Future<MockHttpServletResponse> editing = pool.submit(() -> edit(record, 1, "꺼낸 뒤 고친 제목"));
    boolean waited = waitsOn(hold, editing);
    hold.release.countDown();
    MockHttpServletResponse restored = restoring.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse edited = editing.get(30, TimeUnit.SECONDS);

    assertThat(restored.getStatus()).as(restored.getContentAsString()).isEqualTo(200);
    assertThat(edited.getStatus()).as(edited.getContentAsString()).isEqualTo(200);
    assertThat(waited).as("고치기가 꺼내기의 잠금을 기다림").isTrue();
    assertThat(latest(record)).isEqualTo(2);
    assertThat(trashed(record)).isFalse();
  }
}
