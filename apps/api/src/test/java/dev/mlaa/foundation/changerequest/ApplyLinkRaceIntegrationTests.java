package dev.mlaa.foundation.changerequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.foundation.changerequest.service.ImpactPreviewService;
import dev.mlaa.foundation.changerequest.service.TraceLinkService;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 승인본 변경 반영과 링크 잇기가 실제로 겹칠 때 — 반영이 영향 계획을 고정한 뒤 커밋하기 전에 다른 요청이 대상의 옛 판을 가리키는 링크를 이으면, 그 링크가 재확인 대상
 * 없이 남으면 안 된다. 반영 트랜잭션을 계획 고정 직후에 세워 두고 그 사이에 링크 요청을 보낸다. 서로를 가리키게 고치는 두 저장이 겹쳐 DB가 교착을 끊으면 끊긴 쪽은
 * 409로 답하고 아무것도 남기지 않는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ApplyLinkRaceIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @MockitoSpyBean ImpactPreviewService previews;
  @MockitoSpyBean TraceLinkService links;
  @Autowired PlatformTransactionManager transactions;

  private static final tools.jackson.databind.json.JsonMapper JSON =
      tools.jackson.databind.json.JsonMapper.builder().build();

  private final ExecutorService pool = Executors.newFixedThreadPool(2);
  private PasskeyFlows flows;
  private Cookie admin;
  private ClientPlatform adminDevice;
  private String project;
  private String area;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"겹침 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
  }

  @AfterEach
  void stop() {
    pool.shutdownNow();
  }

  // ---------------------------------------------------------------- 도우미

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

  private MockHttpServletResponse link(String from, String to, int toVersion) throws Exception {
    return mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":%d,\"kind\":\"관련\",\"reason\":\"함께 본다\"}"
                    .formatted(from, to, toVersion),
                admin))
        .andReturn()
        .getResponse();
  }

  private String approval(String body) throws Exception {
    MockHttpServletResponse response =
        mvc.perform(flows.write("/api/v1/approval-challenges", body, admin))
            .andReturn()
            .getResponse();
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
    JsonNode opened = JSON.readTree(response.getContentAsString());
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

  private void approve(String record) throws Exception {
    approval(
        "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":%d}"
            .formatted(record, latest(record)));
  }

  private String approveChangeRequest(String changeRequest) throws Exception {
    String fingerprint =
        flows
            .body(
                mvc.perform(
                        get("/api/v1/change-requests/" + changeRequest + "/impact-preview")
                            .cookie(admin))
                    .andExpect(status().isOk()))
            .path("fingerprint")
            .asString();
    return approval(
        ("{\"target_kind\":\"변경 요청\",\"target_id\":\"%s\",\"target_version\":0,"
                + "\"impact_fingerprint\":\"%s\"}")
            .formatted(changeRequest, fingerprint));
  }

  private String propose(String target) throws Exception {
    MockHttpServletResponse response =
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/change-requests",
                    ("{\"reason\":\"고친다\",\"targets\":[{\"target_id\":\"%s\",\"seen_ver\":%d,"
                            + "\"changes\":[{\"path\":{\"field\":\"title\"},\"new_value\":\"고친 원인\"}]}]}")
                        .formatted(target, latest(target)),
                    admin))
            .andReturn()
            .getResponse();
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
    return JSON.readTree(response.getContentAsString()).path("id").asString();
  }

  private MockHttpServletResponse apply(String changeRequest, String approvalId) throws Exception {
    return mvc.perform(
            post("/api/v1/change-requests/" + changeRequest + "/apply")
                .with(csrf())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"approval_id\":\"%s\"}".formatted(approvalId))
                .cookie(admin))
        .andReturn()
        .getResponse();
  }

  /** 그 기록의 옛 판을 가리키는 열린 링크 가운데 열린 재확인 대상이 없는 것의 수 */
  private long staleWithoutRecheck(String target) throws Exception {
    return count(
        ("select count(*) from mlaa.trace_link l where l.to_id = '%1$s' and l.ended_at is null"
                + " and l.to_ver < (select max(ver) from mlaa.record_version where rec_id = '%1$s')"
                + " and not exists (select 1 from mlaa.recheck_target t where t.cause_rec_id = l.to_id"
                + " and t.target_id = l.from_id and t.close is null)")
            .formatted(target));
  }

  /** 행 잠금을 기다리는 DB 세션의 수 */
  private long waitingOnLock() throws Exception {
    return count(
        "select count(*) from pg_stat_activity where wait_event_type = 'Lock'"
            + " and datname = current_database()");
  }

  // ---------------------------------------------------------------- 시험

  @Test
  void 반영이_계획을_고정한_뒤_대상의_옛_판으로_잇는_링크는_재확인_없이_남지_않는다() throws Exception {
    String target = requirement("원인 요구");
    String uses = requirement("쓰는 요구");
    String late = requirement("그사이 잇는 요구");
    approve(target);
    assertThat(link(uses, target, latest(target)).getStatus()).isEqualTo(201);
    String request = propose(target);
    String approvalId = approveChangeRequest(request);
    int oldVersion = latest(target);

    // 반영이 계획을 고정한 바로 뒤에서 세운다 — 승인 화면 열기의 계산은 지나간 뒤에만 건다
    AtomicBoolean armed = new AtomicBoolean(true);
    CountDownLatch planned = new CountDownLatch(1);
    CountDownLatch release = new CountDownLatch(1);
    // 계획 계산은 트랜잭션 안에서만 불린다(MANDATORY) — 심기도 트랜잭션 안에서 한다
    new TransactionTemplate(transactions)
        .executeWithoutResult(status ->
            doAnswer(
                    invocation -> {
                      Object plan = invocation.callRealMethod();
                      if (armed.getAndSet(false)) {
                        planned.countDown();
                        release.await(30, TimeUnit.SECONDS);
                      }
                      return plan;
                    })
                .when(previews)
                .planForChangeRequest(any()));

    Future<MockHttpServletResponse> applying = pool.submit(() -> apply(request, approvalId));
    assertThat(planned.await(30, TimeUnit.SECONDS)).as("반영이 계획 고정에 닿음").isTrue();
    Future<MockHttpServletResponse> linking = pool.submit(() -> link(late, target, oldVersion));

    // 링크 요청이 끝나거나(반영 커밋 전에 들어감) 행 잠금을 기다릴 때까지 본다
    boolean waited = false;
    for (int i = 0; i < 100 && !linking.isDone(); i++) {
      if (waitingOnLock() > 0) {
        waited = true;
        break;
      }
      Thread.sleep(50);
    }
    release.countDown();
    MockHttpServletResponse applied = applying.get(30, TimeUnit.SECONDS);
    MockHttpServletResponse linked = linking.get(30, TimeUnit.SECONDS);

    assertThat(applied.getStatus()).as(applied.getContentAsString()).isEqualTo(200);
    assertThat(latest(target)).isEqualTo(oldVersion + 1);
    // 옛 판을 가리키는 열린 링크는 모두 재확인 대상이 있다(먼저 있던 링크 포함)
    assertThat(staleWithoutRecheck(target))
        .as("옛 판을 가리키는데 재확인 대상이 없는 링크 — 링크 응답 %d", linked.getStatus())
        .isZero();
    // 링크 요청은 반영이 끝나기를 기다렸고, 그 사이 대상 판이 올라 본 판이 낡았다고 답한다
    assertThat(linked.getStatus()).as(linked.getContentAsString()).isEqualTo(409);
    assertThat(waited).as("링크 요청이 반영의 대상 잠금을 기다림").isTrue();
    assertThat(
            count(
                "select count(*) from mlaa.recheck_target where close is null and cause_rec_id = '"
                    + target
                    + "' and target_id = '"
                    + uses
                    + "'"))
        .isEqualTo(1);
  }

  private String requirementDocument(String title) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        "{\"kind\":\"요구사항 문서\",\"title\":\"%s\",\"field_values\":{\"rg.status\":\"후보\"}}"
                            .formatted(title),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  /** 문서의 상위 칸을 다른 문서로 고친다 — 칸 참조가 상대를 가리키는 링크를 만든다 */
  private MockHttpServletResponse pointTo(String record, String title, String parent)
      throws Exception {
    return mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                "{\"base_version\":1,\"title\":\"%s\",\"field_values\":{\"rg.status\":\"후보\",\"rg.parent\":\"%s\"}}"
                    .formatted(title, parent),
                admin))
        .andReturn()
        .getResponse();
  }

  @Test
  void 서로를_가리키게_고치는_두_저장이_교착하면_한쪽은_409이고_반쪽_저장이_없다() throws Exception {
    String a = requirementDocument("가 문서");
    String b = requirementDocument("나 문서");

    // 두 저장이 저마다 자기 기록을 잠근 채 칸 참조 맞추기에 닿은 뒤에 함께 상대를 잡으러 가게 한다
    AtomicInteger armed = new AtomicInteger(2);
    CyclicBarrier both = new CyclicBarrier(2);
    new TransactionTemplate(transactions)
        .executeWithoutResult(status ->
            doAnswer(
                    invocation -> {
                      if (armed.getAndDecrement() > 0) {
                        both.await(30, TimeUnit.SECONDS);
                      }
                      return invocation.callRealMethod();
                    })
                .when(links)
                .sync(any(), any(), anyInt(), any()));

    Future<MockHttpServletResponse> first = pool.submit(() -> pointTo(a, "가 문서", b));
    Future<MockHttpServletResponse> second = pool.submit(() -> pointTo(b, "나 문서", a));
    MockHttpServletResponse one = first.get(60, TimeUnit.SECONDS);
    MockHttpServletResponse two = second.get(60, TimeUnit.SECONDS);

    assertThat(List.of(one.getStatus(), two.getStatus()))
        .as("%s / %s", one.getContentAsString(), two.getContentAsString())
        .containsExactlyInAnyOrder(200, 409);
    boolean firstLost = one.getStatus() == 409;
    assertThat((firstLost ? one : two).getContentAsString()).contains("version_conflict");
    String loser = firstLost ? a : b;
    String winner = firstLost ? b : a;
    // 끊긴 쪽은 판도 링크도 남지 않았고, 이긴 쪽은 새 판과 상대로 가는 링크 하나
    assertThat(latest(loser)).isEqualTo(1);
    assertThat(latest(winner)).isEqualTo(2);
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where ended_at is null and from_id = '"
                    + loser
                    + "'"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where ended_at is null and from_id = '"
                    + winner
                    + "' and to_id = '"
                    + loser
                    + "'"))
        .isEqualTo(1);
  }
}
