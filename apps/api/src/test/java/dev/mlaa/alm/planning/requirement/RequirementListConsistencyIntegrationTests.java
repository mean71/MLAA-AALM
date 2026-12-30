package dev.mlaa.alm.planning.requirement;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.AgentGateway;
import dev.mlaa.agent.gateway.ToolCall;
import dev.mlaa.alm.planning.api.RequirementDtos.RequirementItem;
import dev.mlaa.alm.planning.api.RequirementDtos.RequirementPage;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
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
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 요구 목록의 고른 조건과 응답 상태 — 요구 SQL이 고른 뒤 보기를 붙이기 전에 요청을 세워 두고, 다른 트랜잭션이 고른 요구 하나를 폐기한 판을 커밋한다. 상태의 재료를
 * 고를 때 함께 읽었으므로 응답의 그 줄 상태는 목록 조건(초안)과 같아야 한다. 사람 길(HTTP)과 에이전트 길(도구) 둘 다 — 격리 수준에 기대지 않는다
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RequirementListConsistencyIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired PlatformTransactionManager transactions;
  @Autowired AgentGateway gateway;
  @MockitoSpyBean RecordAccess records;

  private static final ThreadLocal<Hold> HOLDING = new ThreadLocal<>();
  private final ExecutorService pool = Executors.newSingleThreadExecutor();
  private final List<Hold> holds = new java.util.concurrent.CopyOnWriteArrayList<>();

  private PasskeyFlows flows;
  private Cookie admin;
  private String project;
  private String requirement;

  /** 세워 둘 요청 — 보기를 붙이기(RecordAccess.views) 바로 앞에 선다 */
  private static final class Hold {
    final CountDownLatch reached = new CountDownLatch(1);
    final CountDownLatch release = new CountDownLatch(1);
  }

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "목록 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"목록 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String area = flows.functionArea(admin, project);
    requirement =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            """
                            {"kind":"요구","title":"고른 요구","field_values":{"req.class":"기능",
                             "req.status":"후보","req.group":"%s","req.order":1}}
                            """
                                .formatted(area),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 보기 붙이기는 트랜잭션 안에서만 불린다(MANDATORY) — 심기도 트랜잭션 안에서 한다
    new TransactionTemplate(transactions)
        .executeWithoutResult(status ->
            doAnswer(
                    invocation -> {
                      Hold hold = HOLDING.get();
                      if (hold != null && hold.reached.getCount() > 0) {
                        hold.reached.countDown();
                        if (!hold.release.await(30, TimeUnit.SECONDS)) {
                          throw new AssertionError("세워 둔 요청의 빗장이 30초 안에 풀리지 않음");
                        }
                      }
                      return invocation.callRealMethod();
                    })
                .when(records)
                .views(any(), any(), anyBoolean()));
  }

  @AfterEach
  void stop() throws Exception {
    // 시험이 중간에 실패해도 세워 둔 요청을 풀어 준다 — 다음 시험의 초기화와 겹치지 않게 끝까지 기다린다
    holds.forEach(hold -> hold.release.countDown());
    pool.shutdownNow();
    assertThat(pool.awaitTermination(30, TimeUnit.SECONDS)).as("남은 요청이 끝남").isTrue();
  }

  @Test
  void 사람_길_고른_뒤_폐기돼도_응답_상태는_고른_조건과_같다() throws Exception {
    JsonNode body =
        flows.body(
            held(() ->
                mvc.perform(
                        get("/api/v1/projects/" + project + "/requirements?state=초안").cookie(admin))
                    .andExpect(status().isOk())));
    List<String> states = new ArrayList<>();
    body.path("items").forEach(item -> states.add(item.path("state").asString()));
    assertThat(states).containsOnly("초안");
    assertThat(body.path("items").get(0).path("id").asString()).isEqualTo(requirement);
    assertThat(body.path("items").get(0).path("field_values").path("req.status").asString())
        .isEqualTo("후보");
    discardedNow();
  }

  @Test
  void 에이전트_길_고른_뒤_폐기돼도_응답_상태는_고른_조건과_같다() throws Exception {
    AgentConnection connection = connection();
    RequirementPage page =
        (RequirementPage)
            held(() ->
                gateway
                    .call(
                        connection,
                        new ToolCall("requirement_list", null, null, Map.of("state", "초안")))
                    .body());
    assertThat(page.items()).extracting(RequirementItem::state).containsOnly("초안");
    assertThat(page.items()).extracting(item -> item.id().toString()).containsExactly(requirement);
    assertThat(page.items().get(0).fieldValues()).containsEntry("req.status", "후보");
    discardedNow();
  }

  /** 요청을 다른 스레드에서 보내 보기 붙이기 앞에 세우고, 그사이 고른 요구를 폐기한 판을 커밋한 뒤 놓는다 */
  private <T> T held(Callable<T> call) throws Exception {
    Hold hold = new Hold();
    holds.add(hold);
    Future<T> answer =
        pool.submit(() -> {
          HOLDING.set(hold);
          try {
            return call.call();
          } finally {
            HOLDING.remove();
          }
        });
    try {
      assertThat(hold.reached.await(30, TimeUnit.SECONDS)).as("요청이 보기 붙이기 앞에 섬").isTrue();
      Seeds.run(
          postgres,
          """
          insert into mlaa.record_version (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id, field_values)
          select rec_id, 2, org_id, false, title, origin, clock_timestamp(), def_ver, acc_id,
                 jsonb_set(field_values, '{req.status}', '"폐기"')
          from mlaa.record_version where rec_id = '%s' and ver = 1
          """
              .formatted(requirement));
    } finally {
      hold.release.countDown();
    }
    return answer.get(30, TimeUnit.SECONDS);
  }

  /** 폐기한 판이 정말 들어갔다 — 이제 고르면 초안 목록에 없다 */
  private void discardedNow() throws Exception {
    JsonNode after =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/requirements?state=초안").cookie(admin))
                .andExpect(status().isOk()));
    assertThat(after.path("items").size()).isZero();
  }

  private AgentConnection connection() throws Exception {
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
                Seeds.agentConnection(
                    postgres,
                    row.getObject(3, UUID.class),
                    account,
                    UUID.fromString(project),
                    false),
                "작업");
        return new AgentConnection(current, UUID.fromString(project), false);
      }
    }
  }
}
