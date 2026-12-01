package dev.mlaa.foundation.changerequest;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.foundation.changerequest.dto.ImpactPreviewDtos;
import dev.mlaa.foundation.changerequest.service.ImpactPreviewService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.PrincipalKind;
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
  @Autowired ImpactPreviewService previewService;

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
    // 제품 기본 역할에서 승인은 승인자 역할에만 있다 — 만든 사람(프로젝트 관리자)에게 따로 준다
    flows.grantApprover(postgres, admin, project);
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
    if (!kind.equals("변경 요청")) {
      return "{\"target_kind\":\"%s\",\"target_id\":\"%s\",\"target_version\":%d}"
          .formatted(kind, id, version);
    }
    return challengeBody(kind, id, version, fingerprint(id));
  }

  private static String challengeBody(String kind, String id, int version, String fingerprint) {
    return ("{\"target_kind\":\"%s\",\"target_id\":\"%s\",\"target_version\":%d,"
            + "\"impact_fingerprint\":\"%s\"}")
        .formatted(kind, id, version, fingerprint);
  }

  /** 미리보기를 읽는다 — 화면이 승인 카드 전에 하는 일 */
  private ResultActions preview(String changeRequest, Cookie session) throws Exception {
    return mvc.perform(
        get("/api/v1/change-requests/" + changeRequest + "/impact-preview").cookie(session));
  }

  private String fingerprint(String changeRequest) throws Exception {
    return flows
        .body(preview(changeRequest, admin).andExpect(status().isOk()))
        .path("fingerprint")
        .asString();
  }

  private ResultActions challenge(String changeRequest, String fingerprint) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/approval-challenges",
            challengeBody("변경 요청", changeRequest, 0, fingerprint),
            admin));
  }

  /** 초안으로 고친다(제목만) */
  private void edit(String record, String title) throws Exception {
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                "{\"base_version\":%d,\"title\":\"%s\"}".formatted(latest(record), title),
                admin))
        .andExpect(status().isOk());
  }

  private long denied(String changeRequest) throws Exception {
    return count(
        "select count(*) from mlaa.audit_log where action_id = 'P-BASELINE-CHANGE' and decision <> '허용'"
            + " and target_id = '"
            + changeRequest
            + "'");
  }

  private long used(String approvalId) throws Exception {
    return count("select count(*) from mlaa.approval_use where apr_id = '" + approvalId + "'");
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
    JsonNode shown =
        flows.body(
            preview(request, admin)
                .andExpect(
                    responseSchema("/api/v1/change-requests/{change_request_id}/impact-preview"))
                .andExpect(jsonPath("$.effect").value("재확인 생김"))
                .andExpect(jsonPath("$.first.rows").value(3))
                .andExpect(jsonPath("$.first.records").value(2))
                .andExpect(jsonPath("$.first.same_request").value(1))
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.targets.length()").value(2)));
    assertThat(shown.path("fingerprint").asString()).isEqualTo(plan.fingerprint());
    Set<String> previewed = new HashSet<>();
    for (JsonNode item : shown.path("items")) {
      previewed.add(
          key(
              item.path("cause_id").asString(),
              item.path("record_id").asString(),
              item.path("via_kind").asString(),
              item.has("from_item") ? item.path("from_item").asString() : null,
              item.has("to_item") ? item.path("to_item").asString() : null));
    }
    approveAndApply(request);

    Set<String> created = rechecks(target, second);
    assertThat(created).isEqualTo(keys(plan)).isEqualTo(previewed).hasSize(3);
    long listed = 0;
    for (String cause : List.of(target, second)) {
      listed +=
          flows
              .body(
                  mvc.perform(
                      get("/api/v1/projects/" + project + "/recheck-targets")
                          .param("cause_rec_id", cause)
                          .cookie(admin)))
              .path("total")
              .asLong();
    }
    assertThat(listed).isEqualTo(shown.path("first").path("rows").asLong());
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
    Plan fixed =
        new TransactionTemplate(transactions)
            .execute(status -> {
              scope.organization(organizationId);
              Plan plan = previews.planForChangeRequest(UUID.fromString(request));
              try {
                // 계획을 계산한 트랜잭션이 끝나기 전에 다른 트랜잭션이 대상의 옛 판을 가리키는 링크를 커밋한다
                link(late, target, "관련");
              } catch (Exception e) {
                throw new IllegalStateException(e);
              }
              return plan;
            });
    // 고정된 계획에는 그사이 들어온 링크가 없다 — 반영은 이 계획 줄로만 재확인을 연다
    assertThat(fixed.rows()).extracting(Row::fromId).map(UUID::toString).containsExactly(uses);
    // 그 뒤 다시 계산하면 들어 있다(뒤 묶음의 상대 잠금이 이 차이를 없앤다)
    assertThat(plan(request).rows())
        .extracting(Row::fromId)
        .map(UUID::toString)
        .containsExactlyInAnyOrder(uses, late);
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

  // ---------------------------------------------------------------- 조회 · 지문 묶음 · 반영 대조

  @Test
  void 승인본과_초안이_섞인_요청은_반영할_수_없음으로_보이고_반영은_지금처럼_422다() throws Exception {
    String approved = requirement("승인된 요구");
    String draft = requirement("초안 요구");
    approve(approved);
    String request = propose(approved, draft);
    preview(request, admin)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.effect").value("반영할 수 없음 — 승인본과 초안이 섞임"))
        .andExpect(jsonPath("$.first.rows").value(0));
    String approvalId = approval("변경 요청", request, 0);
    apply(request, approvalId, UUID.randomUUID().toString())
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
  }

  @Test
  void 대상_판이_그사이_바뀐_요청은_반영할_수_없음으로_보인다() throws Exception {
    String target = requirement("고칠 요구");
    String request = propose(target);
    edit(target, "그사이 고침");
    preview(request, admin)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.effect").value("반영할 수 없음 — 대상이 그사이 바뀜"))
        .andExpect(jsonPath("$.targets[0].seen_version").value(1))
        .andExpect(jsonPath("$.targets[0].version").value(2))
        .andExpect(jsonPath("$.targets[0].new_version").value(2));
  }

  @Test
  void 영향_지문은_변경_요청의_승인_화면에만_필수이고_다른_종류에는_받지_않는다() throws Exception {
    String target = requirement("원인 요구");
    String request = propose(target);
    long challenges = count("select count(*) from mlaa.approval_challenge");
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"변경 요청\",\"target_id\":\"%s\",\"target_version\":0}"
                    .formatted(request),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.errors[0].field").value("/impact_fingerprint"));
    String fingerprint = fingerprint(request);
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges", challengeBody("요구", target, 1, fingerprint), admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/impact_fingerprint"));
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                challengeBody("역할 할당", target, 1, fingerprint),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/impact_fingerprint"));
    assertThat(count("select count(*) from mlaa.approval_challenge")).isEqualTo(challenges);
    // 기록의 직접 승인은 지금 그대로(지문 없이 201)
    mvc.perform(flows.write("/api/v1/approval-challenges", challengeBody("요구", target, 1), admin))
        .andExpect(status().isCreated());
    challenge(request, fingerprint).andExpect(status().isCreated());
  }

  @Test
  void 미리보기_뒤_링크가_늘면_승인_화면_열기가_409_영향_칸이고_도전값을_남기지_않는다() throws Exception {
    String target = requirement("원인 요구");
    String late = requirement("나중에 잇는 요구");
    approve(target);
    String request = propose(target);
    String seen = fingerprint(request);
    link(late, target, "관련");
    long challenges = count("select count(*) from mlaa.approval_challenge");
    challenge(request, seen)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"))
        .andExpect(jsonPath("$.errors[0].field").value("/impact_fingerprint"));
    assertThat(count("select count(*) from mlaa.approval_challenge")).isEqualTo(challenges);
    challenge(request, fingerprint(request)).andExpect(status().isCreated());
  }

  @Test
  void 승인_뒤_링크가_늘면_반영이_409이고_업무_변경_없이_승인을_쓰지_않는다() throws Exception {
    String target = requirement("원인 요구");
    String late = requirement("나중에 잇는 요구");
    approve(target);
    String request = propose(target);
    String approvalId = approval("변경 요청", request, 0);
    link(late, target, "관련");
    apply(request, approvalId, UUID.randomUUID().toString())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"))
        .andExpect(jsonPath("$.errors[0].field").value("/impact_fingerprint"));
    assertThat(latest(target)).isEqualTo(1);
    assertThat(used(approvalId)).isZero();
    assertThat(count("select count(*) from mlaa.recheck_target")).isZero();
    assertThat(denied(request)).isEqualTo(1);
  }

  @Test
  void 영향_기록의_링크가_한_대상에서_다른_대상으로_옮겨가면_반영이_409다() throws Exception {
    String x = requirement("대상 하나");
    String y = requirement("대상 둘");
    String z = requirement("영향 기록");
    approve(x);
    approve(y);
    String moving = link(z, x, "근거");
    String request = propose(x, y);
    String approvalId = approval("변경 요청", request, 0);
    // 출발 · 종류는 같고 가리키는 대상만 바뀐다 — 원인 칸이 지문에 없으면 놓치는 경우
    Seeds.run(postgres, "update mlaa.trace_link set ended_at = now() where id = '" + moving + "'");
    link(z, y, "근거");
    apply(request, approvalId, UUID.randomUUID().toString())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.errors[0].field").value("/impact_fingerprint"));
  }

  @Test
  void 승인_뒤_영향_기록에_초안을_저장해도_반영은_된다() throws Exception {
    String target = requirement("원인 요구");
    String uses = requirement("쓰는 요구");
    approve(target);
    link(uses, target, "관련");
    String request = propose(target);
    String approvalId = approval("변경 요청", request, 0);
    edit(uses, "쓰는 요구 초안 고침");
    apply(request, approvalId, UUID.randomUUID().toString()).andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.recheck_target where target_id = '"
                    + uses
                    + "' and target_ver = 2"))
        .isEqualTo(1);
  }

  @Test
  void 미리보기는_읽기만_하고_볼_권한으로_읽으며_다른_조직에는_없는_것으로_보인다() throws Exception {
    String target = requirement("원인 요구");
    String uses = requirement("쓰는 요구");
    approve(target);
    link(uses, target, "관련");
    String request = propose(target);
    long links = count("select count(*) from mlaa.trace_link");
    long audits = count("select count(*) from mlaa.audit_log");
    JsonNode shown =
        flows.body(
            preview(request, admin)
                .andExpect(
                    responseSchema("/api/v1/change-requests/{change_request_id}/impact-preview"))
                .andExpect(jsonPath("$.items[0].record_id").value(uses))
                .andExpect(jsonPath("$.items[0].state").value("생김"))
                .andExpect(jsonPath("$.items[0].via_kind").value("관련"))
                .andExpect(jsonPath("$.items[0].via_version").value(1))
                .andExpect(jsonPath("$.items[0].cause_version").value(2)));
    assertThat(count("select count(*) from mlaa.trace_link")).isEqualTo(links);
    assertThat(count("select count(*) from mlaa.recheck_target")).isZero();
    assertThat(count("select count(*) from mlaa.audit_log")).isEqualTo(audits);

    // 에이전트(프로젝트 연결 주체)도 같은 조회 · 같은 권한으로 읽는다
    String account = flows.body(mvc.perform(get("/api/v1/me").cookie(admin))).path("id").asString();
    UUID link;
    UUID member;
    try (Connection connection = DbAccounts.connectAsAdmin(postgres);
        Statement statement = connection.createStatement();
        ResultSet row =
            statement.executeQuery(
                "select id, mem_id from mlaa.account_link where unlinked_at is null and acc_id = '"
                    + account
                    + "'")) {
      row.next();
      link = row.getObject(1, UUID.class);
      member = row.getObject(2, UUID.class);
    }
    CurrentAccount agent =
        new CurrentAccount(
            UUID.fromString(account),
            organization(),
            link,
            member,
            null,
            "작업",
            PrincipalKind.PROJECT_CONNECTION,
            UUID.randomUUID());
    ImpactPreviewDtos.Preview read = previewService.preview(agent, UUID.fromString(request), 1, 50);
    assertThat(read.fingerprint()).isEqualTo(shown.path("fingerprint").asString());

    // 다른 조직 · 볼 수 없는 사람에게는 없는 것(404) — 거부 감사 한 줄
    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");
    Cookie strangerWork = flows.workSession(stranger, "worker@example.test", Seeds.ORG_ADMIN_ROLE);
    preview(request, strangerWork).andExpect(status().isNotFound());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-VIEW-CONTENT' and decision = '거부'"
                    + " and target_id = '"
                    + request
                    + "'"))
        .isEqualTo(1);
    // 닫힌 요청은 422
    approveAndApply(request);
    preview(request, admin).andExpect(status().isUnprocessableContent());
  }

  @Test
  void 그_뒤_후보는_기록마다_가장_얕은_깊이로_세고_상한_너머가_있으면_더_있음이다() throws Exception {
    String target = requirement("원인 요구");
    approve(target);
    // 순환 A ← B ← C ← A, 갈래 합침 D → B · D → C
    String a = requirement("A");
    String b = requirement("B");
    String c = requirement("C");
    String d = requirement("D");
    link(a, target, "관련");
    link(b, a, "관련");
    link(c, b, "관련");
    link(a, c, "관련");
    link(d, b, "관련");
    link(d, c, "관련");
    // 깊이 7 사슬 X1 → 원인, X2 → X1, …, X7 → X6
    List<String> chain = new ArrayList<>();
    for (int i = 1; i <= 7; i++) {
      chain.add(requirement("X" + i));
    }
    link(chain.get(0), target, "근거");
    for (int i = 1; i < chain.size(); i++) {
      link(chain.get(i), chain.get(i - 1), "근거");
    }
    String request = propose(target);
    preview(request, admin)
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/change-requests/{change_request_id}/impact-preview"))
        .andExpect(jsonPath("$.first.rows").value(2))
        .andExpect(jsonPath("$.later.records").value(7))
        .andExpect(jsonPath("$.later.by_depth[0].depth").value(2))
        .andExpect(jsonPath("$.later.by_depth[0].records").value(2))
        .andExpect(jsonPath("$.later.by_depth[1].depth").value(3))
        .andExpect(jsonPath("$.later.by_depth[1].records").value(3))
        .andExpect(jsonPath("$.later.by_depth[2].records").value(1))
        .andExpect(jsonPath("$.later.by_depth[3].depth").value(5))
        .andExpect(jsonPath("$.later.by_depth[3].records").value(1))
        .andExpect(jsonPath("$.later.max_depth").value(5))
        .andExpect(jsonPath("$.later.cut_off").value(true));
  }
}
