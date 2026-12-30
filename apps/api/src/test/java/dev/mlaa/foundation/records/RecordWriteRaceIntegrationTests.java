package dev.mlaa.foundation.records;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.changerequest.service.TraceLinkService;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.port.ProjectStatePort;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 같은 기록에 두 쓰기가 겹칠 때 — 먼저 온 요청을 본 처리 뒤 커밋 전(허용 감사 자리)에 세워 두고, 다른 요청이 그 기록의 잠금을 기다리게 한 뒤 놓는다. 판정은 잠근
 * 뒤 다시 읽은 값으로 해야 한다. 기다림은 세워 둔 요청의 DB 연결 번호(PID)가 막고 있는 연결이 있는지로 본다.
 */
@SpringBootTest(
    properties =
        // 잠금 제한은 기다림 관찰 마감(10초)과 빗장 해제보다 넉넉하게 — 교착 대신 잠금 시간 초과(55P03)로 409가 나지 않게
        "spring.datasource.hikari.connection-init-sql="
            + "SET lock_timeout = '20s'; SET statement_timeout = '40s'")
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
  @MockitoSpyBean TraceLinkService links;
  @MockitoSpyBean ProjectStatePort projectState;

  private final ExecutorService pool = Executors.newFixedThreadPool(2);
  private static final ThreadLocal<Hold> HOLDING = new ThreadLocal<>();
  private static final ThreadLocal<Later> LATER = new ThreadLocal<>();
  private final List<Hold> holds = new ArrayList<>();

  /** 응답마다 그 요청의 결과 — 409의 원인(처리한 예외)을 요청별로 보려고 남긴다 */
  private final Map<MockHttpServletResponse, MvcResult> results =
      Collections.synchronizedMap(new IdentityHashMap<>());

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private String project;
  private String area;

  /** 세워 둘 요청 하나 — 본 처리를 마치고 커밋하기 전에 선다 */
  private static final class Hold {
    /** 참 = 첫 참조 맞추기 호출 앞에 선다(일괄 쓰기의 중간), 거짓 = 허용 감사 자리(본 처리 뒤 · 커밋 전) */
    final boolean atSync;

    Hold() {
      this(false);
    }

    Hold(boolean atSync) {
      this.atSync = atSync;
    }

    final CountDownLatch reached = new CountDownLatch(1);
    final CountDownLatch release = new CountDownLatch(1);
    volatile int pid;
  }

  /** 뒤에 보낸 요청(B) — 그 요청의 DB 연결 번호를 트랜잭션 첫머리(보관 확인)에서 적는다 */
  private static final class Later {
    volatile int pid;
    final Future<MockHttpServletResponse> future;

    Later(ExecutorService pool, Callable<MockHttpServletResponse> call) {
      Later self = this;
      this.future =
          pool.submit(() -> {
            LATER.set(self);
            try {
              return call.call();
            } finally {
              LATER.remove();
            }
          });
    }

    MockHttpServletResponse get(long timeout, TimeUnit unit) throws Exception {
      return future.get(timeout, unit);
    }
  }

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "겹침 조직");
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
                      stand(false);
                      return null;
                    })
                .when(audit)
                .allowed(any(AuditActor.class), any(AuditEntry.class)));
    // 참조 맞추기는 트랜잭션 안에서만 불린다(MANDATORY) — 심기도 트랜잭션 안에서 한다
    new TransactionTemplate(transactions)
        .executeWithoutResult(status ->
            doAnswer(
                    invocation -> {
                      stand(true);
                      return invocation.callRealMethod();
                    })
                .when(links)
                .sync(any(), any(), anyInt(), any()));
    // 보관 확인은 쓰기 트랜잭션의 첫머리(잠금 앞)다 — 뒤에 보낸 요청의 스레드에서만 연결 번호를 적는다
    new TransactionTemplate(transactions)
        .executeWithoutResult(status ->
            doAnswer(
                    invocation -> {
                      Later later = LATER.get();
                      if (later != null && later.pid == 0) {
                        later.pid = backendPid();
                      }
                      return invocation.callRealMethod();
                    })
                .when(projectState)
                .requireWritable(any()));
  }

  /** 이 스레드가 세울 요청이고 그 자리이면 처음 한 번 선다 */
  private void stand(boolean atSync) throws Exception {
    Hold hold = HOLDING.get();
    if (hold != null && hold.atSync == atSync && hold.reached.getCount() > 0) {
      hold.pid = backendPid();
      hold.reached.countDown();
      if (!hold.release.await(30, TimeUnit.SECONDS)) {
        throw new AssertionError("세워 둔 요청의 빗장이 30초 안에 풀리지 않음");
      }
    }
  }

  @AfterEach
  void stop() throws Exception {
    // 시험이 중간에 실패해도 세워 둔 요청을 풀어 준다(빗장 해제의 finally) — 다음 시험의 초기화와 겹치지 않게 끝까지 기다린다
    holds.forEach(hold -> hold.release.countDown());
    pool.shutdownNow();
    assertThat(pool.awaitTermination(30, TimeUnit.SECONDS)).as("남은 요청이 끝남").isTrue();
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
    holds.add(hold);
    Future<MockHttpServletResponse> future =
        pool.submit(() -> {
          HOLDING.set(hold);
          try {
            return call.call();
          } finally {
            HOLDING.remove();
          }
        });
    boolean reached = hold.reached.await(30, TimeUnit.SECONDS);
    if (!reached && future.isDone()) {
      MockHttpServletResponse early = future.get();
      assertThat(reached)
          .as("먼저 온 요청이 서기 전에 끝남: %d %s", early.getStatus(), early.getContentAsString())
          .isTrue();
    }
    assertThat(reached).as("먼저 온 요청이 커밋 앞에 섬").isTrue();
    return future;
  }

  /** 뒤에 보낸 요청을 다른 스레드에서 보낸다 */
  private Later later(Callable<MockHttpServletResponse> call) {
    return new Later(pool, call);
  }

  /**
   * 뒤에 보낸 요청(B)이 세워 둔 요청(A)의 잠금을 기다리면 true — 두 연결을 번호로 특정한다(다른 연결이 A를 기다려도 세지 않는다). B가 먼저 끝나거나
   * 10초(경과 시간)가 지나면 false
   */
  private boolean waitsOn(Hold hold, Later later) throws Exception {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    while (System.nanoTime() < deadline) {
      if (later.future.isDone()) {
        return false;
      }
      int pid = later.pid;
      if (pid != 0
          && count(
                  "select count(*) from pg_stat_activity where pid = "
                      + pid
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
    return requirement(title, area);
  }

  /** 그 기능 영역을 가리키는 요구 */
  private String requirement(String title, String group) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1}}
                        """
                            .formatted(title, group),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private static String requirementValues(String group) {
    return "{\"req.class\":\"기능\",\"req.status\":\"후보\",\"req.group\":\"%s\",\"req.order\":1}"
        .formatted(group);
  }

  /** 요구가 가리키는 기능 영역을 바꾼다 */
  private MockHttpServletResponse move(String record, int base, String group) throws Exception {
    return kept(
        mvc.perform(
                flows.put(
                    "/api/v1/records/" + record,
                    "{\"base_version\":%d,\"title\":\"옮긴 요구\",\"field_values\":%s}"
                        .formatted(base, requirementValues(group)),
                    admin))
            .andReturn());
  }

  /** 일괄 쓰기(전부 아니면 없음) */
  private MockHttpServletResponse batch(List<String> items) throws Exception {
    return kept(
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/records:batch",
                    "{\"mode\":\"전부 아니면 없음\",\"items\":[%s]}".formatted(String.join(",", items)),
                    admin))
            .andReturn());
  }

  private static String editAreaItem(String key, String record, int base) {
    return ("{\"op\":\"고치기\",\"client_key\":\"%s\",\"record_id\":\"%s\",\"base_version\":%d,"
            + "\"title\":\"고친 영역\",\"field_values\":{\"rg.status\":\"후보\"}}")
        .formatted(key, record, base);
  }

  private MockHttpServletResponse kept(MvcResult result) {
    results.put(result.getResponse(), result);
    return result.getResponse();
  }

  /** 응답 가운데 409가 하나이고, 그 요청이 처리한 예외의 원인 사슬에 교착(40P01)이 있다 — 잠금 시간 초과(55P03)와 가른다 */
  private void lostToDeadlock(MockHttpServletResponse... responses) {
    List<MockHttpServletResponse> conflicts =
        Arrays.stream(responses).filter(response -> response.getStatus() == 409).toList();
    assertThat(conflicts).as("409인 요청 하나").hasSize(1);
    MvcResult result = results.get(conflicts.get(0));
    assertThat(result).as("그 요청의 결과를 남김").isNotNull();
    List<String> states = new ArrayList<>();
    Throwable cause = result.getResolvedException();
    while (cause != null) {
      if (cause instanceof SQLException sql && sql.getSQLState() != null) {
        states.add(sql.getSQLState());
      }
      cause = cause.getCause();
    }
    assertThat(states).as("409의 원인이 교착(40P01)").contains("40P01");
  }

  /** 살아 있는 기록에서 휴지통의 기록으로 가는 열린 추적 링크의 수 */
  private long liveToTrashed() throws Exception {
    return count(
        "select count(*) from mlaa.trace_link l join mlaa.record f on f.id = l.from_id"
            + " join mlaa.record t on t.id = l.to_id where l.ended_at is null"
            + " and f.trashed_at is null and t.trashed_at is not null");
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
    return kept(
        mvc.perform(
                flows.put(
                    "/api/v1/records/" + record,
                    "{\"base_version\":%d,\"title\":\"%s\"}".formatted(base, title),
                    admin))
            .andReturn());
  }

  private MockHttpServletResponse remove(String record, int base) throws Exception {
    return kept(
        mvc.perform(
                flows.write(
                    "/api/v1/records/" + record + "/delete",
                    "{\"base_version\":%d}".formatted(base),
                    admin))
            .andReturn());
  }

  private MockHttpServletResponse restore(String record, int base) throws Exception {
    return kept(
        mvc.perform(
                flows.write(
                    "/api/v1/records/" + record + "/restore",
                    "{\"base_version\":%d}".formatted(base),
                    admin))
            .andReturn());
  }

  private MockHttpServletResponse revert(String record, int base, int to) throws Exception {
    return kept(
        mvc.perform(
                flows.write(
                    "/api/v1/records/" + record + "/revert",
                    "{\"base_version\":%d,\"to_version\":%d}".formatted(base, to),
                    admin))
            .andReturn());
  }

  // ---------------------------------------------------------------- 시험

  @Test
  @DisplayName("[0023 11-3] 휴지통에 넣는 중에 고친 기록은 새 버전을 쌓지 않는다")
  void 휴지통에_넣는_중에_고치기() throws Exception {
    String record = requirement("넣을 요구");
    Hold hold = new Hold();
    Future<MockHttpServletResponse> removing = held(hold, () -> remove(record, 1));
    Later editing = later(() -> edit(record, 1, "고친 제목"));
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
    Later reverting = later(() -> revert(record, 2, 1));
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
    Later editing = later(() -> edit(record, 1, "꺼낸 뒤 고친 제목"));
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

  @Test
  @DisplayName("[0023 11-4] 기능 영역을 휴지통에 넣는 중에 그 영역을 가리키게 고친 요구는 저장하지 않는다")
  void 영역을_휴지통에_넣는_중에_가리키게_고치기() throws Exception {
    String target = flows.functionArea(admin, project);
    String record = requirement("옮길 요구");
    Hold hold = new Hold();
    Future<MockHttpServletResponse> removing = held(hold, () -> remove(target, 1));
    Later moving = later(() -> move(record, 1, target));
    boolean waited = waitsOn(hold, moving);
    hold.release.countDown();
    MockHttpServletResponse removed = removing.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse moved = moving.get(30, TimeUnit.SECONDS);

    assertThat(removed.getStatus()).as(removed.getContentAsString()).isEqualTo(200);
    assertThat(waited).as("고치기가 영역 잠금을 기다림").isTrue();
    assertThat(moved.getStatus()).as(moved.getContentAsString()).isEqualTo(422);
    assertThat(moved.getContentAsString()).contains("이 프로젝트의 요구사항 문서 기록이어야 합니다");
    assertThat(latest(record)).isEqualTo(1);
    assertThat(liveToTrashed()).isZero();
  }

  @Test
  @DisplayName("[0023 11-4] 기능 영역을 휴지통에 넣는 중에 그 영역을 가리키는 요구를 꺼내지 않는다")
  void 영역을_휴지통에_넣는_중에_가리키는_요구_꺼내기() throws Exception {
    String target = flows.functionArea(admin, project);
    String record = requirement("꺼낼 요구", target);
    assertThat(remove(record, 1).getStatus()).isEqualTo(200);
    Hold hold = new Hold();
    Future<MockHttpServletResponse> removing = held(hold, () -> remove(target, 1));
    Later restoring = later(() -> restore(record, 1));
    boolean waited = waitsOn(hold, restoring);
    hold.release.countDown();
    MockHttpServletResponse removed = removing.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse restored = restoring.get(30, TimeUnit.SECONDS);

    assertThat(removed.getStatus()).as(removed.getContentAsString()).isEqualTo(200);
    assertThat(restored.getStatus()).as(restored.getContentAsString()).isEqualTo(422);
    assertThat(waited).as("꺼내기가 영역 잠금을 기다림").isTrue();
    assertThat(restored.getContentAsString()).contains("이 프로젝트의 요구사항 문서 기록이어야 합니다");
    assertThat(trashed(record)).isTrue();
    assertThat(liveToTrashed()).isZero();
  }

  @Test
  @DisplayName("[0023 11-4] 요구를 휴지통에서 꺼내는 중에 그 요구가 가리키는 영역을 휴지통에 넣지 않는다")
  void 요구를_꺼내는_중에_가리키는_영역_넣기() throws Exception {
    String target = flows.functionArea(admin, project);
    String record = requirement("꺼낼 요구", target);
    assertThat(remove(record, 1).getStatus()).isEqualTo(200);
    Hold hold = new Hold();
    Future<MockHttpServletResponse> restoring = held(hold, () -> restore(record, 1));
    Later removing = later(() -> remove(target, 1));
    boolean waited = waitsOn(hold, removing);
    hold.release.countDown();
    MockHttpServletResponse restored = restoring.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse removed = removing.get(30, TimeUnit.SECONDS);

    assertThat(restored.getStatus()).as(restored.getContentAsString()).isEqualTo(200);
    assertThat(removed.getStatus()).as(removed.getContentAsString()).isEqualTo(422);
    assertThat(waited).as("영역 넣기가 꺼내기의 영역 잠금을 기다림").isTrue();
    assertThat(removed.getContentAsString()).contains("가리키는 요구 1건");
    assertThat(trashed(target)).isFalse();
    assertThat(liveToTrashed()).isZero();
  }

  @Test
  @DisplayName("[0023 11-14] 일괄 쓰기의 앞 건이 번호를 쥔 동안 영역을 가리키는 요구 만들기는 기다렸다 둘 다 저장한다")
  void 일괄_쓰기_중간에_영역을_가리키는_요구_만들기() throws Exception {
    String target = flows.functionArea(admin, project);
    String create =
        "{\"op\":\"만들기\",\"client_key\":\"new\",\"kind\":\"요구\",\"title\":\"일괄 요구\",\"field_values\":%s}"
            .formatted(requirementValues(area));
    Hold hold = new Hold(true);
    Future<MockHttpServletResponse> batching =
        held(hold, () -> batch(List.of(create, editAreaItem("area", target, 1))));
    Later creating =
        later(() ->
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        "{\"kind\":\"요구\",\"title\":\"영역을 가리키는 요구\",\"field_values\":%s}"
                            .formatted(requirementValues(target)),
                        admin))
                .andReturn()
                .getResponse());
    boolean waited = waitsOn(hold, creating);
    hold.release.countDown();
    MockHttpServletResponse batched = batching.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse created = creating.get(30, TimeUnit.SECONDS);

    assertThat(waited).as("만들기가 일괄 쓰기의 번호 잠금을 기다림").isTrue();
    assertThat(batched.getStatus()).as(batched.getContentAsString()).isEqualTo(201);
    assertThat(created.getStatus()).as(created.getContentAsString()).isEqualTo(201);
    assertThat(latest(target)).isEqualTo(2);
  }

  @Test
  @DisplayName("[0023 11-16] 꺼내기와 같은 두 기록을 고치는 일괄 쓰기가 교착하면 한쪽은 409이고 일괄은 전부 되돌린다")
  void 꺼내기와_일괄_고치기의_교착() throws Exception {
    String target = flows.functionArea(admin, project);
    String record = requirement("꺼낼 요구", target);
    assertThat(remove(record, 1).getStatus()).isEqualTo(200);
    String editRecord =
        ("{\"op\":\"고치기\",\"client_key\":\"req\",\"record_id\":\"%s\",\"base_version\":1,"
                + "\"title\":\"고친 요구\",\"field_values\":%s}")
            .formatted(record, requirementValues(target));
    Hold hold = new Hold(true);
    Future<MockHttpServletResponse> batching =
        held(hold, () -> batch(List.of(editAreaItem("area", target, 1), editRecord)));
    Later restoring = later(() -> restore(record, 1));
    boolean waited = waitsOn(hold, restoring);
    hold.release.countDown();
    MockHttpServletResponse batched = batching.get(60, TimeUnit.SECONDS);
    MockHttpServletResponse restored = restoring.get(60, TimeUnit.SECONDS);

    assertThat(waited).as("꺼내기가 일괄 쓰기의 영역 잠금을 기다림").isTrue();
    // 꺼내기가 이기면 꺼냄 200 · 일괄 409, 일괄이 이기면 꺼내기 409 · 일괄은 휴지통의 요구라 422
    assertThat(List.of(restored.getStatus(), batched.getStatus()))
        .as("%s / %s", restored.getContentAsString(), batched.getContentAsString())
        .isIn(List.of(200, 409), List.of(409, 422));
    lostToDeadlock(restored, batched);
    assertThat(latest(target)).as("일괄은 전부 되돌림").isEqualTo(1);
    assertThat(latest(record)).isEqualTo(1);
    assertThat(trashed(record)).isEqualTo(restored.getStatus() != 200);
    assertThat(liveToTrashed()).isZero();
  }

  /** 결정의 값 — 상태만 바꿔 보낸다(나머지 칸은 만들 때 그대로) */
  private static String decisionValues(String member, String state) {
    return "{\"dec.date\":\"2026-12-03\",\"dec.owner\":\"%s\",\"dec.status\":\"%s\"}"
        .formatted(member, state);
  }

  private MockHttpServletResponse decide(
      String record, int base, String member, String state, Cookie who) throws Exception {
    return kept(
        mvc.perform(
                flows.put(
                    "/api/v1/records/" + record,
                    "{\"base_version\":%d,\"title\":\"겹친 결정\",\"field_values\":%s}"
                        .formatted(base, decisionValues(member, state)),
                    who))
            .andReturn());
  }

  @Test
  @DisplayName("[0023 10-31] 아직 없는 다음 판을 기준으로 보낸 고치기는 앞 판으로 판정받지 않고 충돌로 돌려보낸다")
  void 앞질러_보낸_기준_판으로_반려하기() throws Exception {
    flows.grantApprover(postgres, admin, project);
    // 쓰기 권한만 — 프로젝트 편집자(결정 쓰기는 있고 승인은 없음)
    Cookie writer = flows.workSession(owner, "writer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(admin, writer, Seeds.PROJECT_MEMBER_ROLE, project);
    String member;
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'admin@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
    String record =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            "{\"kind\":\"결정\",\"title\":\"겹친 결정\",\"field_values\":{\"dec.date\":\"2026-12-03\",\"dec.owner\":\"%s\"}}"
                                .formatted(member),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 판 2 = 승인 권한자가 반려
    MockHttpServletResponse rejected = decide(record, 1, member, "반려", admin);
    assertThat(rejected.getStatus()).as(rejected.getContentAsString()).isEqualTo(200);

    // 승인 권한자가 반려를 걷는 고치기(판 3)를 커밋 앞에 세우고, 쓰기 권한만 가진 계정이 아직 없는 판 3을 기준으로 반려를 보낸다
    Hold hold = new Hold();
    Future<MockHttpServletResponse> lifting =
        held(hold, () -> decide(record, 2, member, "제안", admin));
    Later rejecting = later(() -> decide(record, 3, member, "반려", writer));
    boolean waited = waitsOn(hold, rejecting);
    hold.release.countDown();
    MockHttpServletResponse lifted = lifting.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse late = rejecting.get(30, TimeUnit.SECONDS);

    assertThat(lifted.getStatus()).as(lifted.getContentAsString()).isEqualTo(200);
    assertThat(late.getStatus()).as(late.getContentAsString()).isEqualTo(409);
    assertThat(waited).as("뒤 요청이 앞 요청의 기록 잠금을 기다림").isTrue();
    assertThat(late.getContentAsString()).contains("version_conflict");
    assertThat(latest(record)).isEqualTo(3);
    assertThat(
            flows
                .body(
                    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
                        .andExpect(status().isOk()))
                .path("field_values")
                .path("dec.status")
                .asString())
        .isEqualTo("제안");
  }

  @Test
  @DisplayName("[0023 10-31] 아직 없는 다음 판을 기준으로 보낸 되돌리기는 앞 판으로 판정받지 않고 충돌로 돌려보낸다")
  void 앞질러_보낸_기준_판으로_반려판_되돌리기() throws Exception {
    flows.grantApprover(postgres, admin, project);
    // 쓰기 권한만 — 프로젝트 편집자(결정 쓰기는 있고 승인은 없음)
    Cookie writer = flows.workSession(owner, "revert-writer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(admin, writer, Seeds.PROJECT_MEMBER_ROLE, project);
    String member;
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'admin@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
    String record =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            "{\"kind\":\"결정\",\"title\":\"되돌릴 결정\",\"field_values\":{\"dec.date\":\"2026-12-03\",\"dec.owner\":\"%s\"}}"
                                .formatted(member),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 판 2 = 승인 권한자가 반려
    MockHttpServletResponse rejected = decide(record, 1, member, "반려", admin);
    assertThat(rejected.getStatus()).as(rejected.getContentAsString()).isEqualTo(200);

    // 승인 권한자가 반려를 걷는 고치기(판 3 = 제안)를 커밋 앞에 세우고, 쓰기 권한만 가진 계정이 아직 없는 판 3을 기준으로 반려 판 2로 되돌린다.
    // 잠그기 전에 읽은 판 2에서는 상태가 반려 그대로라 쓰기 행위로 판정된다 — 잠근 뒤 판 3이면 반려로 바꾸는 승인 행위다
    Hold hold = new Hold();
    Future<MockHttpServletResponse> lifting =
        held(hold, () -> decide(record, 2, member, "제안", admin));
    Later reverting =
        later(() ->
            kept(
                mvc.perform(
                        flows.write(
                            "/api/v1/records/" + record + "/revert",
                            "{\"base_version\":3,\"to_version\":2}",
                            writer))
                    .andReturn()));
    boolean waited = waitsOn(hold, reverting);
    hold.release.countDown();
    MockHttpServletResponse lifted = lifting.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse late = reverting.get(30, TimeUnit.SECONDS);

    assertThat(lifted.getStatus()).as(lifted.getContentAsString()).isEqualTo(200);
    assertThat(late.getStatus()).as(late.getContentAsString()).isEqualTo(409);
    assertThat(waited).as("뒤 요청이 앞 요청의 기록 잠금을 기다림").isTrue();
    assertThat(late.getContentAsString()).contains("version_conflict");
    // 새 판 없음 — 반려를 걷은 판 3이 그대로
    assertThat(latest(record)).isEqualTo(3);
    assertThat(
            flows
                .body(
                    mvc.perform(get("/api/v1/records/" + record).cookie(admin))
                        .andExpect(status().isOk()))
                .path("field_values")
                .path("dec.status")
                .asString())
        .isEqualTo("제안");
    // 충돌 감사 — 잠근 뒤 확인한 판 3을 남기고 새 판은 없다
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + record
                    + "' and decision = '버전 불일치' and reason = '버전 불일치'"
                    + " and from_ver = 3 and to_ver is null"))
        .isEqualTo(1);
  }

  // ---------------------------------------------------------------- 결함 ②의 남은 길 — 수동 링크 · 딸린 줄

  /** 그 종류의 기록을 만들고 응답을 돌려준다 */
  private MockHttpServletResponse createRecord(String kind, String title, String values)
      throws Exception {
    return kept(
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/records",
                    "{\"kind\":\"%s\",\"title\":\"%s\",\"field_values\":{%s}}"
                        .formatted(kind, title, values),
                    admin))
            .andReturn());
  }

  private String created(String kind, String title, String values) throws Exception {
    MockHttpServletResponse response = createRecord(kind, title, values);
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
    java.util.regex.Matcher id =
        java.util.regex.Pattern.compile("\"id\":\"([^\"]+)\"")
            .matcher(response.getContentAsString());
    assertThat(id.find()).isTrue();
    return id.group(1);
  }

  /** 시퀀스 — 참여자 둘과, 그 API를 가리키는 메시지 하나 */
  private static String sequenceValues(String person, String server, String api) {
    return ("\"sqp_lines\":[{\"sqp.no\":\"1\",\"sqp.el\":\"%s\"},{\"sqp.no\":\"2\",\"sqp.el\":\"%s\"}],"
            + "\"sqm_lines\":[{\"sqm.no\":\"1\",\"sqm.from\":\"1\",\"sqm.to\":\"2\",\"sqm.text\":\"주문\","
            + "\"sqm.api\":\"%s\",\"sqm.sync\":true,\"sqm.reply\":false}],\"sqf_lines\":[]")
        .formatted(person, server, api);
  }

  /** 시퀀스에 쓸 참여자 둘과 API 하나 */
  private String[] sequenceParts() throws Exception {
    String person = created("아키텍처 요소", "고객", "\"ael.kind\":\"사람\",\"ael.phase\":\"목표\"");
    String server = created("아키텍처 요소", "주문 서버", "\"ael.kind\":\"컨테이너\",\"ael.phase\":\"목표\"");
    String api = created("API", "주문 받기", "\"api.method\":\"POST\",\"api.path\":\"/orders\"");
    return new String[] {person, server, api};
  }

  @Test
  @DisplayName("[0023 11-4] 휴지통의 요구를 꺼낼 때 그 요구가 이은 링크가 휴지통의 영역을 가리키면 꺼내지 않는다")
  void 수동_링크가_휴지통_영역을_가리키는_요구_꺼내기() throws Exception {
    String other = flows.functionArea(admin, project);
    String record = requirement("링크를 건 요구");
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                    .formatted(record, other),
                admin))
        .andExpect(status().isCreated());
    assertThat(remove(record, latest(record)).getStatus()).isEqualTo(200);
    // 휴지통의 요구는 가리키는 요구로 세지 않는다 — 영역은 휴지통에 간다
    MockHttpServletResponse areaRemoved = remove(other, 1);
    assertThat(areaRemoved.getStatus()).as(areaRemoved.getContentAsString()).isEqualTo(200);

    MockHttpServletResponse restored = restore(record, latest(record));

    assertThat(restored.getStatus()).as(restored.getContentAsString()).isEqualTo(422);
    assertThat(restored.getContentAsString()).contains("휴지통에 있는 기록으로 이은 링크가 있어 꺼내지 못합니다");
    assertThat(trashed(record)).isTrue();
    assertThat(liveToTrashed()).isZero();
  }

  @Test
  @DisplayName("[0023 11-4] API를 휴지통에 넣는 중에 그 API를 메시지 줄로 가리키는 시퀀스는 만들지 않는다")
  void API를_휴지통에_넣는_중에_가리키는_시퀀스_만들기() throws Exception {
    String[] parts = sequenceParts();
    Hold hold = new Hold();
    Future<MockHttpServletResponse> removing = held(hold, () -> remove(parts[2], 1));
    Later creating =
        later(() -> createRecord("시퀀스", "주문 흐름", sequenceValues(parts[0], parts[1], parts[2])));
    boolean waited = waitsOn(hold, creating);
    hold.release.countDown();
    MockHttpServletResponse removed = removing.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse made = creating.get(30, TimeUnit.SECONDS);

    assertThat(removed.getStatus()).as(removed.getContentAsString()).isEqualTo(200);
    assertThat(made.getStatus()).as(made.getContentAsString()).isEqualTo(422);
    assertThat(waited).as("만들기가 API 잠금을 기다림").isTrue();
    assertThat(count("select count(*) from mlaa.record where kind = '시퀀스'")).isZero();
  }

  @Test
  @DisplayName("[0023 11-4] API를 휴지통에 넣는 중에 그 API를 메시지 줄로 가리키는 시퀀스를 꺼내지 않는다")
  void API를_휴지통에_넣는_중에_가리키는_시퀀스_꺼내기() throws Exception {
    String[] parts = sequenceParts();
    String sequence = created("시퀀스", "주문 흐름", sequenceValues(parts[0], parts[1], parts[2]));
    assertThat(remove(sequence, 1).getStatus()).isEqualTo(200);
    Hold hold = new Hold();
    Future<MockHttpServletResponse> removing = held(hold, () -> remove(parts[2], 1));
    Later restoring = later(() -> restore(sequence, 1));
    boolean waited = waitsOn(hold, restoring);
    hold.release.countDown();
    MockHttpServletResponse removed = removing.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse restored = restoring.get(30, TimeUnit.SECONDS);

    assertThat(removed.getStatus()).as(removed.getContentAsString()).isEqualTo(200);
    assertThat(restored.getStatus()).as(restored.getContentAsString()).isEqualTo(422);
    assertThat(waited).as("꺼내기가 API 잠금을 기다림").isTrue();
    assertThat(trashed(sequence)).isTrue();
  }

  @Test
  @DisplayName("[0023 11-16] 시퀀스 고치기와 그 참여자 · 시퀀스를 고치는 일괄 쓰기가 교착하면 한쪽은 409이고 일괄은 전부 되돌린다")
  void 시퀀스_고치기와_일괄_고치기의_교착() throws Exception {
    String[] parts = sequenceParts();
    String other = created("아키텍처 요소", "점원", "\"ael.kind\":\"사람\",\"ael.phase\":\"목표\"");
    String sequence = created("시퀀스", "주문 흐름", sequenceValues(other, parts[1], parts[2]));
    String editElement =
        ("{\"op\":\"고치기\",\"client_key\":\"el\",\"record_id\":\"%s\",\"base_version\":1,\"title\":\"고친 참여자\","
                + "\"field_values\":{\"ael.kind\":\"사람\",\"ael.phase\":\"목표\"}}")
            .formatted(parts[0]);
    String editSequence =
        "{\"op\":\"고치기\",\"client_key\":\"seq\",\"record_id\":\"%s\",\"base_version\":1,\"title\":\"일괄로 고친 흐름\",\"field_values\":{%s}}"
            .formatted(sequence, sequenceValues(parts[0], parts[1], parts[2]));
    Hold hold = new Hold(true);
    Future<MockHttpServletResponse> batching =
        held(hold, () -> batch(List.of(editElement, editSequence)));
    // 고치기는 참여자를 E로 바꾼다 — 새로 가리키는 줄 대상만 잠근다
    Later editing =
        later(() -> editSequence(sequence, 1, sequenceValues(parts[0], parts[1], parts[2])));
    boolean waited = waitsOn(hold, editing);
    hold.release.countDown();
    MockHttpServletResponse batched = batching.get(60, TimeUnit.SECONDS);
    MockHttpServletResponse edited = editing.get(60, TimeUnit.SECONDS);

    // 시퀀스 고치기가 이기면 200 · 일괄 409, 일괄이 이기면 고치기 409 · 일괄 201
    assertThat(waited).as("시퀀스 고치기가 일괄 쓰기의 참여자 잠금을 기다림").isTrue();
    assertThat(List.of(edited.getStatus(), batched.getStatus()))
        .as("%s / %s", edited.getContentAsString(), batched.getContentAsString())
        .isIn(List.of(200, 409), List.of(409, 201));
    lostToDeadlock(edited, batched);
    assertThat(latest(parts[0]))
        .as("일괄은 전부 되돌리거나 전부 남김")
        .isEqualTo(batched.getStatus() == 201 ? 2 : 1);
    assertThat(latest(sequence)).isEqualTo(2);
  }

  /** 시퀀스를 그 값으로 고친다 */
  private MockHttpServletResponse editSequence(String record, int base, String values)
      throws Exception {
    return kept(
        mvc.perform(
                flows.put(
                    "/api/v1/records/" + record,
                    "{\"base_version\":%d,\"title\":\"고친 흐름\",\"field_values\":{%s}}"
                        .formatted(base, values),
                    admin))
            .andReturn());
  }

  private MockHttpServletResponse link(String from, String to) throws Exception {
    return kept(
        mvc.perform(
                flows.write(
                    "/api/v1/trace-links",
                    "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                        .formatted(from, to),
                    admin))
            .andReturn());
  }

  @Test
  @DisplayName("[0023 11-4] 서로 수동 링크로 이은 휴지통의 요구 둘은 어느 쪽이든 꺼낼 수 있다")
  void 서로_이은_휴지통_요구_꺼내기() throws Exception {
    String first = requirement("앞 요구");
    String second = requirement("뒤 요구");
    assertThat(link(first, second).getStatus()).isEqualTo(201);
    assertThat(link(second, first).getStatus()).isEqualTo(201);
    assertThat(remove(first, latest(first)).getStatus()).isEqualTo(200);
    assertThat(remove(second, latest(second)).getStatus()).isEqualTo(200);

    MockHttpServletResponse restored = restore(first, latest(first));

    // 요구 → 요구 링크는 휴지통 넣기가 세어 막는 짝이 아니다 — 먼저 잇고 뒤에 상대를 휴지통에 넣어도 생기는 상태라 꺼낼 때 막지 않는다
    assertThat(restored.getStatus()).as(restored.getContentAsString()).isEqualTo(200);
    MockHttpServletResponse other = restore(second, latest(second));
    assertThat(other.getStatus()).as(other.getContentAsString()).isEqualTo(200);
  }

  @Test
  @DisplayName("[0023 11-4] 휴지통의 오류 코드를 오류 줄로 가리키는 API 만들기는 지금처럼 받는다")
  void 휴지통_오류_코드를_가리키는_API_만들기() throws Exception {
    String error =
        created(
            "오류 코드",
            "볼 수 없음",
            "\"erc.code\":\"not_visible\",\"erc.http\":\"404\",\"erc.message\":\"찾을 수 없습니다\"");
    assertThat(remove(error, 1).getStatus()).isEqualTo(200);

    MockHttpServletResponse made =
        createRecord(
            "API",
            "볼 수 없는 경로",
            "\"api.method\":\"GET\",\"api.path\":\"/hidden\",\"ape_lines\":[{\"ape.err\":\"%s\"}]"
                .formatted(error));

    // 오류 코드 줄은 만들 때도 휴지통을 거부하지 않는다(검사가 없음 — 기존 동작). 잠금 재확인도 그 동작을 바꾸지 않는다
    assertThat(made.getStatus()).as(made.getContentAsString()).isEqualTo(201);
  }

  @Test
  @DisplayName("[0023 11-16] 시퀀스 저장과 그 참여자에서 시퀀스로 잇기가 교착하면 한쪽은 409이고 반쪽 저장이 없다")
  void 시퀀스_저장과_참여자에서_잇기의_교착() throws Exception {
    // ID 차례가 참여자 < 시퀀스여야 잇기가 참여자를 먼저 잡는다 — 참여자를 먼저 만든다
    String joined = created("아키텍처 요소", "결제 서버", "\"ael.kind\":\"컨테이너\",\"ael.phase\":\"목표\"");
    String[] parts = sequenceParts();
    String sequence = created("시퀀스", "주문 흐름", sequenceValues(parts[0], parts[1], parts[2]));
    Hold hold = new Hold(true);
    Future<MockHttpServletResponse> saving =
        held(hold, () -> editSequence(sequence, 1, sequenceValues(parts[0], joined, parts[2])));
    Later linking = later(() -> link(joined, sequence));
    boolean waited = waitsOn(hold, linking);
    hold.release.countDown();
    MockHttpServletResponse saved = saving.get(60, TimeUnit.SECONDS);
    MockHttpServletResponse linked = linking.get(60, TimeUnit.SECONDS);

    assertThat(waited).as("잇기가 저장의 시퀀스 잠금을 기다림").isTrue();
    // 저장이 이기면 200 · 잇기 409, 잇기가 이기면 저장 409 · 잇기 201
    assertThat(List.of(saved.getStatus(), linked.getStatus()))
        .as("%s / %s", saved.getContentAsString(), linked.getContentAsString())
        .isIn(List.of(200, 409), List.of(409, 201));
    lostToDeadlock(saved, linked);
    assertThat(latest(sequence)).isEqualTo(saved.getStatus() == 200 ? 2 : 1);
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where from_id = '"
                    + joined
                    + "' and to_id = '"
                    + sequence
                    + "' and ended_at is null"))
        .isEqualTo(linked.getStatus() == 201 ? 1 : 0);
  }

  private static String tableItem(String name) {
    return "\"tbl.lname\":\"%s\",\"tbl.type\":\"기본\",\"tbl.view\":\"둘 다\"".formatted(name);
  }

  private static String columnItem(String table, int order, String name) {
    return ("\"col.table\":\"%s\",\"col.order\":%d,\"col.lname\":\"%s\",\"col.notnull\":true,"
            + "\"col.pii\":false,\"col.enc\":false,\"col.view\":\"둘 다\"")
        .formatted(table, order, name);
  }

  private static String constraintItem(String table, String kind, String name, String column) {
    return "\"tcn.table\":\"%s\",\"tcn.kind\":\"%s\",\"tcn.pname\":\"%s\",\"tcnc_lines\":[{\"tcc.col\":\"%s\"}]"
        .formatted(table, kind, name, column);
  }

  private static String editItem(String key, String record, String title, String values) {
    return ("{\"op\":\"고치기\",\"client_key\":\"%s\",\"record_id\":\"%s\",\"base_version\":1,"
            + "\"title\":\"%s\",\"field_values\":{%s}}")
        .formatted(key, record, title, values);
  }

  @Test
  @DisplayName("[0023 11-16] 제약 꺼내기와 다른 제약 · 그 컬럼을 고치는 일괄 쓰기가 교착하면 한쪽은 409이고 일괄은 전부 되돌린다")
  void 제약_꺼내기와_일괄_고치기의_교착() throws Exception {
    String table = created("테이블", "주문", tableItem("주문"));
    String column = created("컬럼", "주문 ID", columnItem(table, 1, "주문 ID"));
    String otherColumn = created("컬럼", "주문 번호", columnItem(table, 2, "주문 번호"));
    String primary =
        created("테이블 제약", "pk_order", constraintItem(table, "기본 키", "pk_order", column));
    String unique =
        created("테이블 제약", "uq_order", constraintItem(table, "유일 키", "uq_order", otherColumn));
    assertThat(remove(primary, 1).getStatus()).isEqualTo(200);
    // 일괄: 제약 D 고치기(종류 검사가 프로젝트 구조 잠금) → 컬럼 K 고치기(K 배타 잠금)
    Hold hold = new Hold(true);
    Future<MockHttpServletResponse> batching =
        held(
            hold,
            () ->
                batch(
                    List.of(
                        editItem(
                            "uq",
                            unique,
                            "uq_order",
                            constraintItem(table, "유일 키", "uq_order", otherColumn)),
                        editItem("col", column, "주문 ID", columnItem(table, 1, "주문 아이디")))));
    // 꺼내기: 제약 C 잠금 → 줄 대상 K 공유 잠금 → 종류 검사의 프로젝트 구조 잠금에서 일괄을 기다림
    Later restoring = later(() -> restore(primary, 1));
    boolean waited = waitsOn(hold, restoring);
    hold.release.countDown();
    MockHttpServletResponse batched = batching.get(60, TimeUnit.SECONDS);
    MockHttpServletResponse restored = restoring.get(60, TimeUnit.SECONDS);

    assertThat(waited).as("꺼내기가 일괄 쓰기의 프로젝트 구조 잠금을 기다림").isTrue();
    // 꺼내기가 이기면 200 · 일괄 409, 일괄이 이기면 꺼내기 409 · 일괄 201
    assertThat(List.of(restored.getStatus(), batched.getStatus()))
        .as("%s / %s", restored.getContentAsString(), batched.getContentAsString())
        .isIn(List.of(200, 409), List.of(409, 201));
    lostToDeadlock(restored, batched);
    int expected = batched.getStatus() == 201 ? 2 : 1;
    assertThat(latest(unique)).as("일괄은 전부 되돌리거나 전부 남김").isEqualTo(expected);
    assertThat(latest(column)).as("일괄은 전부 되돌리거나 전부 남김").isEqualTo(expected);
    assertThat(trashed(primary)).isEqualTo(restored.getStatus() != 200);
  }
}
