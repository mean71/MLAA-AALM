package dev.mlaa.foundation.changerequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.port.ImpactPreviewPort;
import dev.mlaa.global.port.ImpactPreviewPort.Plan;
import dev.mlaa.global.port.ImpactPreviewPort.Row;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 승인 전 영향 — 미리보기의 1단계와 반영 뒤 생긴 재확인 대상이 같은 계산에서 나온다. 같은 요청으로 함께 반영된 기록 사이의 옛 판 연결은 새 판으로 다시 이어 서로
 * 재확인을 만들지 않는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ImpactPreviewIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired ImpactPreviewPort previews;
  @Autowired PlatformTransactionManager transactions;
  @Autowired DbScope scope;

  private static final tools.jackson.databind.json.JsonMapper JSON =
      tools.jackson.databind.json.JsonMapper.builder().build();

  private PasskeyFlows flows;
  private Cookie owner;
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
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"영향 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    area = flows.functionArea(admin, project);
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

  /** 사람이 잇는 링크 — 상대의 지금 판을 가리킨다 */
  private String link(String from, String to, String kind) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/trace-links",
                        "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":%d,\"kind\":\"%s\",\"reason\":\"함께 본다\"}"
                            .formatted(from, to, latest(to), kind),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  /** 승인 화면을 열고 패스키를 다시 확인해 승인 ID를 받는다 */
  private String approval(String kind, String id, int version) throws Exception {
    var response =
        mvc.perform(
                flows.write("/api/v1/approval-challenges", challengeBody(kind, id, version), admin))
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

  private String challengeBody(String kind, String id, int version) throws Exception {
    return "{\"target_kind\":\"%s\",\"target_id\":\"%s\",\"target_version\":%d}"
        .formatted(kind, id, version);
  }

  /** 기록의 지금 판을 직접 승인한다 */
  private void approve(String record) throws Exception {
    approval("요구", record, latest(record));
  }

  /** 대상마다 제목을 바꾸는 변경 요청 — 넘긴 차례대로 본문에 적는다 */
  private String propose(String... targets) throws Exception {
    List<String> parts = new ArrayList<>();
    for (String target : targets) {
      parts.add(
          "{\"target_id\":\"%s\",\"seen_ver\":%d,\"changes\":[{\"path\":{\"field\":\"title\"},\"new_value\":\"%s\"}]}"
              .formatted(target, latest(target), "고친 " + target.substring(0, 8)));
    }
    var response =
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/change-requests",
                    "{\"reason\":\"함께 고친다\",\"targets\":[" + String.join(",", parts) + "]}",
                    admin))
            .andReturn()
            .getResponse();
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
    return JSON.readTree(response.getContentAsString()).path("id").asString();
  }

  private ResultActions apply(String changeRequest, String approvalId, String key)
      throws Exception {
    return mvc.perform(
        post("/api/v1/change-requests/" + changeRequest + "/apply")
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"approval_id\":\"%s\"}".formatted(approvalId))
            .cookie(admin));
  }

  /** 승인받아 반영한다 */
  private void approveAndApply(String changeRequest) throws Exception {
    String approvalId = approval("변경 요청", changeRequest, 0);
    apply(changeRequest, approvalId, UUID.randomUUID().toString()).andExpect(status().isOk());
  }

  private UUID organization() throws Exception {
    try (Connection connection = DbAccounts.connectAsAdmin(postgres);
        Statement statement = connection.createStatement();
        ResultSet row =
            statement.executeQuery(
                "select org_id from mlaa.project where id = '" + project + "'")) {
      row.next();
      return row.getObject(1, UUID.class);
    }
  }

  /** 포트로 계획을 계산한다 — 조직 맥락을 건 트랜잭션 안 */
  private Plan plan(String changeRequest) throws Exception {
    UUID organizationId = organization();
    return new TransactionTemplate(transactions)
        .execute(status -> {
          scope.organization(organizationId);
          return previews.planForChangeRequest(UUID.fromString(changeRequest));
        });
  }

  /** 줄 열쇠 = 원인 · 영향 기록 · 종류 · 출발 줄 · 상대 줄 */
  private static String key(
      Object cause, Object from, Object kind, Object fromItem, Object toItem) {
    return cause + "|" + from + "|" + kind + "|" + fromItem + "|" + toItem;
  }

  private static Set<String> keys(Plan plan) {
    return plan.rows().stream()
        .filter(row -> !row.alreadyOpen())
        .map(row -> key(row.causeId(), row.fromId(), row.kind(), row.fromItem(), row.toItem()))
        .collect(Collectors.toSet());
  }

  /** 그 원인 기록들이 낳은 재확인 대상 줄 열쇠(열린 것) */
  private Set<String> rechecks(String... causes) throws Exception {
    Set<String> out = new HashSet<>();
    try (Connection connection = DbAccounts.connectAsAdmin(postgres);
        Statement statement = connection.createStatement();
        ResultSet row =
            statement.executeQuery(
                "select cause_rec_id, target_id, via_kind, target_item, cause_item from mlaa.recheck_target"
                    + " where close is null and cause_rec_id in ('"
                    + String.join("','", causes)
                    + "')")) {
      while (row.next()) {
        out.add(
            key(
                row.getString(1),
                row.getString(2),
                row.getString(3),
                row.getString(4),
                row.getString(5)));
      }
    }
    return out;
  }

  private long mutualRechecks(String a, String b) throws Exception {
    return count(
        ("select count(*) from mlaa.recheck_target where (cause_rec_id = '%s' and target_id = '%s')"
                + " or (cause_rec_id = '%s' and target_id = '%s')")
            .formatted(a, b, b, a));
  }

  // ---------------------------------------------------------------- 시험

  @Test
  void 미리보기_1단계는_반영_뒤_생긴_재확인과_같다() throws Exception {
    String target = requirement("원인 요구");
    String second = requirement("함께 바뀌는 요구");
    String uses = requirement("쓰는 요구");
    String grounds = requirement("근거로 삼은 요구");
    approve(target);
    approve(second);
    link(uses, target, "관련");
    link(grounds, target, "근거");
    link(grounds, second, "근거");
    link(second, target, "근거");
    String request = propose(target, second);

    Plan plan = plan(request);
    assertThat(plan.effect()).isEqualTo("재확인 생김");
    assertThat(plan.sameRequest()).isEqualTo(1);
    approveAndApply(request);

    Set<String> created = rechecks(target, second);
    assertThat(created).isEqualTo(keys(plan)).hasSize(3);
    assertThat(count("select count(*) from mlaa.recheck_target")).isEqualTo(plan.rows().size());
    // 반영 뒤 재확인 수가 옛 계산과 달라지는 것은 같은 요청 대상끼리뿐이다 — 둘째 요구에는 원인 요구 때문인 재확인이 없다
    assertThat(mutualRechecks(target, second)).isZero();
  }

  @Test
  void 끊은_링크_휴지통_출발_자기_링크는_빼고_보관_출발은_넣으며_열린_같은_재확인은_다시_만들지_않는다() throws Exception {
    String target = requirement("원인 요구");
    String ended = requirement("끊은 링크의 출발");
    String trashed = requirement("휴지통 출발");
    String archived = requirement("보관 출발");
    String open = requirement("이미 열린 재확인");
    link(open, target, "관련");
    approve(target);
    approveAndApply(propose(target));
    assertThat(count("select count(*) from mlaa.recheck_target")).isEqualTo(1);
    String endedLink = link(ended, target, "관련");
    Seeds.run(
        postgres, "update mlaa.trace_link set ended_at = now() where id = '" + endedLink + "'");
    link(trashed, target, "관련");
    Seeds.run(
        postgres,
        ("update mlaa.record set trashed_at = now(),"
                + " trashed_by_id = (select acc_id from mlaa.record_version where rec_id = '%s' limit 1)"
                + " where id = '%s'")
            .formatted(trashed, trashed));
    link(archived, target, "관련");
    // 보관은 판을 고치는 일이라 버전 보호 트리거를 이 연결에서만 끄고 적는다(시험 자료 준비)
    Seeds.run(
        postgres,
        "set session_replication_role = replica; update mlaa.record_version set archived = true where rec_id = '"
            + archived
            + "'");
    Seeds.run(
        postgres,
        ("insert into mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind)"
                + " select gen_random_uuid(), org_id, id, id, 1, '관련' from mlaa.record where id = '%s'")
            .formatted(target));
    String request = propose(target);

    Plan plan = plan(request);
    assertThat(plan.rows())
        .extracting(Row::fromId)
        .map(UUID::toString)
        .containsExactlyInAnyOrder(archived, open);
    assertThat(plan.rows())
        .filteredOn(Row::alreadyOpen)
        .extracting(Row::fromId)
        .map(UUID::toString)
        .containsExactly(open);
    Set<String> before = rechecks(target);
    approveAndApply(request);
    Set<String> created = new HashSet<>(rechecks(target));
    created.removeAll(before);
    assertThat(created).isEqualTo(keys(plan));
    assertThat(count("select count(*) from mlaa.recheck_target where target_id = '" + open + "'"))
        .isEqualTo(1);
  }

  @Test
  void 같은_요청으로_함께_반영된_기록_사이의_옛_판_연결은_새_판으로_다시_잇고_서로_재확인이_없다() throws Exception {
    String first = requirement("첫 요구");
    String second = requirement("둘째 요구");
    String other = requirement("첫 요구를 쓰는 요구");
    approve(first);
    approve(second);
    String forward = link(first, second, "근거");
    String backward = link(second, first, "관련");
    link(other, first, "관련");
    String request = propose(first, second);

    Plan plan = plan(request);
    // 서로 가리키는 두 링크는 같은 요청 대상끼리라 1단계에서 빠지고 수만 남는다
    assertThat(plan.sameRequest()).isEqualTo(2);
    assertThat(plan.rows()).extracting(Row::fromId).map(UUID::toString).containsExactly(other);
    approveAndApply(request);

    assertThat(mutualRechecks(first, second)).isZero();
    assertThat(rechecks(first, second)).isEqualTo(keys(plan));
    // 옛 줄은 끊긴 채 남고, 새 줄은 같은 종류 · 이유로 상대의 새 판을 가리킨다(사람 링크의 출발 판은 그대로)
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where ended_at is not null and id in ('"
                    + forward
                    + "','"
                    + backward
                    + "')"))
        .isEqualTo(2);
    assertThat(
            count(
                ("select count(*) from mlaa.trace_link where from_id = '%s' and to_id = '%s' and ended_at is null"
                        + " and to_ver = %d and kind = '근거' and reason = '함께 본다'"
                        + " and from_ver is not distinct from (select from_ver from mlaa.trace_link where id = '%s')")
                    .formatted(first, second, latest(second), forward)))
        .isEqualTo(1);
    assertThat(
            count(
                ("select count(*) from mlaa.trace_link where from_id = '%s' and to_id = '%s' and ended_at is null"
                        + " and to_ver = %d and kind = '관련'")
                    .formatted(second, first, latest(first))))
        .isEqualTo(1);
    // 나가는 쪽에서 「낡은 버전 참조」 표지가 없다
    mvc.perform(get("/api/v1/records/" + first + "/trace-links").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[?(@.to_id == '" + second + "')].stale").value(false));
  }

  @Test
  void 다시_이은_뒤_같은_둘을_다시_함께_바꿔도_서로_재확인이_없다() throws Exception {
    String first = requirement("첫 요구");
    String second = requirement("둘째 요구");
    approve(first);
    approve(second);
    link(first, second, "근거");
    link(second, first, "관련");
    approveAndApply(propose(first, second));
    String again = propose(second, first);
    assertThat(plan(again).sameRequest()).isEqualTo(2);
    approveAndApply(again);
    assertThat(mutualRechecks(first, second)).isZero();
    assertThat(
            count(
                ("select count(*) from mlaa.trace_link where ended_at is null and from_id in ('%s','%s')"
                        + " and to_id in ('%s','%s') and from_id <> to_id")
                    .formatted(first, second, first, second)))
        .isEqualTo(2);
  }

  @Test
  void 쓰는_차례가_달라도_생기는_재확인은_같다() throws Exception {
    // 앞 짝은 출발(가리키는 쪽)을 먼저, 뒤 짝은 나중에 만들어 기록 ID 차례 — 쓰는 차례 — 가 거꾸로다
    String a1 = requirement("앞 짝 출발");
    String b1 = requirement("앞 짝 상대");
    String b2 = requirement("뒤 짝 상대");
    String a2 = requirement("뒤 짝 출발");
    String watcher = requirement("둘 다 보는 요구");
    for (String record : List.of(a1, b1, a2, b2)) {
      approve(record);
    }
    link(a1, b1, "근거");
    link(a2, b2, "근거");
    for (String record : List.of(a1, b1, a2, b2)) {
      link(watcher, record, "관련");
    }
    approveAndApply(propose(a1, b1));
    approveAndApply(propose(a2, b2));
    assertThat(mutualRechecks(a1, b1)).isZero();
    assertThat(mutualRechecks(a2, b2)).isZero();
    assertThat(
            count(
                "select count(*) from mlaa.recheck_target where cause_rec_id in ('"
                    + a1
                    + "','"
                    + b1
                    + "')"))
        .isEqualTo(2)
        .isEqualTo(
            count(
                "select count(*) from mlaa.recheck_target where cause_rec_id in ('"
                    + a2
                    + "','"
                    + b2
                    + "')"));
  }

  @Test
  void 초안_대상의_변경_요청은_재확인을_만들지_않는다() throws Exception {
    String target = requirement("초안 요구");
    String uses = requirement("쓰는 요구");
    link(uses, target, "관련");
    String request = propose(target);
    Plan plan = plan(request);
    assertThat(plan.effect()).isEqualTo("재확인 없음 — 초안 대상");
    assertThat(plan.rows()).isEmpty();
    approveAndApply(request);
    assertThat(count("select count(*) from mlaa.recheck_target")).isZero();
  }

  @Test
  void 같은_요청_ID로_다시_보내면_그래프가_바뀌어도_앞_결과를_돌려준다() throws Exception {
    String target = requirement("원인 요구");
    String uses = requirement("쓰는 요구");
    String late = requirement("나중에 잇는 요구");
    approve(target);
    link(uses, target, "관련");
    String request = propose(target);
    String approvalId = approval("변경 요청", request, 0);
    String key = UUID.randomUUID().toString();
    String first =
        apply(request, approvalId, key)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(count("select count(*) from mlaa.recheck_target")).isEqualTo(1);
    link(late, target, "관련");
    String again =
        apply(request, approvalId, key)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(again).isEqualTo(first);
    assertThat(count("select count(*) from mlaa.recheck_target")).isEqualTo(1);
  }

  /**
   * 알려진 틈(뒤 묶음) — 반영이 계획을 고정한 뒤 다른 트랜잭션이 대상의 옛 판을 가리키는 링크를 커밋하면 그 링크에는 재확인이 생기지 않는다. 링크 쓰기가 상대 기록을
   * 잠그면 기대값을 뒤집는다. 기본 빌드에서는 돌리지 않는다(MLAA_KNOWN_GAPS=1일 때만).
   */
  @Test
  @Tag("known-gap")
  @EnabledIfEnvironmentVariable(named = "MLAA_KNOWN_GAPS", matches = "1")
  void 계획을_고정한_뒤_들어온_링크에는_재확인이_생기지_않는다_알려진_틈() throws Exception {
    String target = requirement("원인 요구");
    String uses = requirement("쓰는 요구");
    String late = requirement("그사이 잇는 요구");
    approve(target);
    link(uses, target, "관련");
    String request = propose(target);
    UUID organizationId = organization();
    new TransactionTemplate(transactions)
        .executeWithoutResult(status -> {
          scope.organization(organizationId);
          Plan plan = previews.planForChangeRequest(UUID.fromString(request));
          try {
            link(late, target, "관련");
          } catch (Exception e) {
            throw new IllegalStateException(e);
          }
          previews.open(organizationId, plan);
        });
    assertThat(count("select count(*) from mlaa.recheck_target where target_id = '" + uses + "'"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.recheck_target where target_id = '" + late + "'"))
        .isZero();
  }

  @Test
  void 첫_단계_질의는_조직_상대_색인을_쓸_수_있다() throws Exception {
    // 기록 40개가 서로를 가리키는 링크 1,560줄 — 상대 기록 하나가 전체의 1/40이 되게 하고 통계를 모은다
    List<String> records = new ArrayList<>();
    for (int i = 0; i < 40; i++) {
      records.add(requirement("요구 " + i));
    }
    String target = records.get(0);
    Seeds.run(
        postgres,
        ("insert into mlaa.trace_link (id, org_id, from_id, to_id, to_ver, kind)"
                + " select gen_random_uuid(), f.org_id, f.id, t.id, 1, '관련'"
                + " from mlaa.record f join mlaa.record t on t.org_id = f.org_id and t.id <> f.id"
                + " where f.project_id = '%s' and t.project_id = '%s' and f.kind = '요구' and t.kind = '요구';"
                + " analyze mlaa.trace_link; analyze mlaa.record;")
            .formatted(project, project));
    StringBuilder plan = new StringBuilder();
    try (Connection connection = DbAccounts.connectAsAdmin(postgres);
        Statement statement = connection.createStatement()) {
      for (boolean seqscan : List.of(true, false)) {
        statement.execute("set enable_seqscan = " + seqscan);
        try (ResultSet row =
            statement.executeQuery(
                ("explain select l.to_id, l.from_id, l.kind, l.from_item, l.to_item, min(l.to_ver)"
                        + " from mlaa.trace_link l join mlaa.record f on f.id = l.from_id"
                        + " where l.org_id = '%s'"
                        + " and l.to_id = '%s' and l.ended_at is null and l.to_ver < 2 and l.from_id <> '%s'"
                        + " and f.trashed_at is null and f.purged_at is null"
                        + " group by l.to_id, l.from_id, l.kind, l.from_item, l.to_item")
                    .formatted(organization(), target, target))) {
          plan.append("-- enable_seqscan = ").append(seqscan).append('\n');
          while (row.next()) {
            plan.append(row.getString(1)).append('\n');
          }
        }
      }
    }
    System.out.println(plan);
    assertThat(plan.toString()).contains("ix_trace_link__to");
  }
}
