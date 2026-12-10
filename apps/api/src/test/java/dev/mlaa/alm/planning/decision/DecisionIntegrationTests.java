package dev.mlaa.alm.planning.decision;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.foundation.records.api.RecordWrites;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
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

/**
 * 의사결정 기록 — 종류 「결정」이 기록 엔진 위에서 도는가: 새 결정은 제안으로만, 조항 번호는 서버가 매기고 다시 쓰지 않음, 채택(승인)은 보이는 상태로 계산, 대체 ·
 * 보완은 결정끼리의 추적 링크(조항까지)이고 대체 표시는 저장하지 않고 계산, 목록의 찾기 · 거르기 · 쪽, 의사결정 관리대장.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DecisionIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired RecordWrites records;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private ClientPlatform adminDevice;
  private String project;
  private String member;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "결정 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"결정 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    flows.grantApprover(postgres, admin, project);
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'admin@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
  }

  private static String clause(String key, String text) {
    return "{\"client_line_key\":\"%s\",\"dcl.text\":\"%s\"}".formatted(key, text);
  }

  private String decision(String title, String clauses) {
    return """
    {"kind":"결정","title":"%s","field_values":{"dec.date":"2026-12-03","dec.owner":"%s",
     "dec.context":"%s 맥락","dec.options":"다른 안","dec.result":"얻는 것과 치르는 것","dcl_lines":[%s]}}
    """
        .formatted(title, member, title, clauses);
  }

  private String create(String title, String clauses) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        decision(title, clauses),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private JsonNode read(String id) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/records/" + id).cookie(admin)));
  }

  private JsonNode list(String... params) throws Exception {
    var request = get("/api/v1/projects/" + project + "/decisions").cookie(admin);
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return flows.body(mvc.perform(request).andExpect(status().isOk()));
  }

  private JsonNode item(JsonNode page, String id) {
    for (JsonNode item : page.path("items")) {
      if (item.path("id").asString().equals(id)) {
        return item;
      }
    }
    throw new AssertionError("목록에 없는 결정 — " + id);
  }

  private void approve(String id, int version) throws Exception {
    JsonNode opened =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"기록(종류 무관)\",\"target_id\":\"%s\",\"target_version\":%d}"
                            .formatted(id, version),
                        admin))
                .andExpect(status().isCreated()));
    mvc.perform(
            flows.write(
                "/api/v1/approvals",
                "{\"challenge_id\":\"%s\",\"credential\":%s}"
                    .formatted(
                        opened.path("id").asString(),
                        flows.assertion(adminDevice, opened.path("public_key"))),
                admin))
        .andExpect(status().isCreated());
  }

  private org.springframework.test.web.servlet.ResultActions link(
      String from, String to, int toVersion, String kind, String clause) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/trace-links",
            "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":%d,\"kind\":\"%s\"%s}"
                .formatted(
                    from,
                    to,
                    toVersion,
                    kind,
                    clause == null ? "" : ",\"to_clause\":\"" + clause + "\""),
            admin));
  }

  @Test
  void 새_결정은_제안으로_생기고_조항_번호는_서버가_매긴다() throws Exception {
    String id =
        create("내보내기는 문서 보기에서만", clause("a", "목록에는 단추를 두지 않는다") + "," + clause("b", "문서 보기에만 둔다"));
    JsonNode first = read(id);
    assertThat(first.path("no").asString()).isEqualTo("DEC-0001");
    assertThat(first.path("field_values").path("dec.status").asString()).isEqualTo("제안");
    JsonNode lines = first.path("field_values").path("dcl_lines");
    assertThat(lines).hasSize(2);
    assertThat(lines.get(0).path("dcl.no").asString()).isEqualTo("1");
    assertThat(lines.get(1).path("dcl.no").asString()).isEqualTo("2");
    int kept = lines.get(0).path("line_id").asInt();

    // 다른 상태로는 만들지 못한다 — 승인은 값 목록에도 없다
    for (String status : new String[] {"반려", "승인"}) {
      mvc.perform(
              flows.write(
                  "/api/v1/projects/" + project + "/records",
                  """
                  {"kind":"결정","title":"바로 %s","field_values":{"dec.date":"2026-12-03","dec.owner":"%s","dec.status":"%s"}}
                  """
                      .formatted(status, member, status),
                  admin))
          .andExpect(status().isUnprocessableContent());
    }
    // 없는 날짜 · 이 조직에 없는 구성원은 받지 않는다
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                """
                {"kind":"결정","title":"날짜","field_values":{"dec.date":"2026-02-30","dec.owner":"%s"}}
                """
                    .formatted(member),
                admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                """
                {"kind":"결정","title":"담당","field_values":{"dec.date":"2026-12-03","dec.owner":"00000000-0000-4000-8000-000000000001"}}
                """,
                admin))
        .andExpect(status().isUnprocessableContent());

    // 조항 하나를 빼고 새 조항을 더한다 — 뺀 번호는 다시 쓰지 않는다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":1,"title":"내보내기는 문서 보기에서만","field_values":{"dec.date":"2026-12-03","dec.owner":"%s",
                 "dec.status":"제안","dcl_lines":[{"line_id":%d,"dcl.no":"1","dcl.text":"목록에는 단추를 두지 않는다"},%s]}}
                """
                    .formatted(member, kept, clause("c", "상세에도 두지 않는다")),
                admin))
        .andExpect(status().isOk());
    JsonNode second = read(id).path("field_values").path("dcl_lines");
    assertThat(second).hasSize(2);
    assertThat(second.get(1).path("dcl.no").asString()).isEqualTo("3");
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.decision_clause where ver = 1"))
        .isEqualTo(2);
  }

  @Test
  void 채택하면_보이는_상태가_승인이_되고_목록에서_거른다() throws Exception {
    String adopted = create("채택할 결정", clause("a", "첫 조항"));
    String proposed = create("제안인 결정", clause("a", "첫 조항"));
    String rejected = create("반려할 결정", clause("a", "첫 조항"));
    approve(adopted, 1);
    int lineId =
        read(rejected).path("field_values").path("dcl_lines").get(0).path("line_id").asInt();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + rejected,
                """
                {"base_version":1,"title":"반려할 결정","field_values":{"dec.date":"2026-12-03","dec.owner":"%s",
                 "dec.status":"반려","dcl_lines":[{"line_id":%d,"dcl.no":"1","dcl.text":"첫 조항"}]}}
                """
                    .formatted(member, lineId),
                admin))
        .andExpect(status().isOk());

    JsonNode all = list();
    assertThat(all.path("total").asInt()).isEqualTo(3);
    assertThat(all.path("items").get(0).path("no").asString()).isEqualTo("DEC-0001");
    assertThat(item(all, adopted).path("field_values").path("dec.status").asString())
        .isEqualTo("승인");
    assertThat(item(all, adopted).path("state").asString()).isEqualTo("승인");
    assertThat(item(all, adopted).path("approved_version").asInt()).isEqualTo(1);
    assertThat(item(all, proposed).path("field_values").path("dec.status").asString())
        .isEqualTo("제안");
    assertThat(item(all, rejected).path("field_values").path("dec.status").asString())
        .isEqualTo("반려");
    // 저장 값에는 승인이 없다 — 승인 사실에서 계산한다
    assertThat(read(adopted).path("field_values").path("dec.status").asString()).isEqualTo("제안");

    assertThat(list("filter", "dec.status:eq:제안").path("total").asInt()).isEqualTo(1);
    assertThat(list("filter", "dec.status:in:제안,승인").path("total").asInt()).isEqualTo(2);
    assertThat(list("filter", "dec.status:ne:반려").path("total").asInt()).isEqualTo(2);
    assertThat(list("filter", "dec.owner:eq:" + member).path("total").asInt()).isEqualTo(3);
    assertThat(list("q", "제안인").path("total").asInt()).isEqualTo(1);
    assertThat(list("sort", "-no", "size", "25").path("items").get(0).path("no").asString())
        .isEqualTo("DEC-0003");
    // 모르는 열 · 값 · 정렬 · 쪽 크기는 거부한다(조용히 무시하지 않는다)
    for (String[] bad :
        new String[][] {
          {"filter", "title:eq:x"},
          {"filter", "dec.status:eq:없는 값"},
          {"filter", "dec.status:like:제안"},
          {"sort", "dec.owner"},
          {"size", "7"}
        }) {
      mvc.perform(
              get("/api/v1/projects/" + project + "/decisions").param(bad[0], bad[1]).cookie(admin))
          .andExpect(status().isUnprocessableContent());
    }
    // 승인된 결정은 직접 고치지 못한다(변경 요청으로)
    mvc.perform(
            flows.put("/api/v1/records/" + adopted, "{\"base_version\":1,\"title\":\"바꿈\"}", admin))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 대체는_결정끼리의_링크이고_대체_표시는_조항에서_계산한다() throws Exception {
    String old = create("옛 결정", clause("a", "첫 조항") + "," + clause("b", "둘째 조항"));
    String next = create("새 결정", clause("a", "첫 조항을 바꾼다"));
    String other = create("또 다른 결정", clause("a", "둘째 조항을 바꾼다"));
    String area = flows.functionArea(admin, project);

    // 결정이 아닌 기록과는 대체로 잇지 못하고, 없는 조항 · 결정이 아닌 상대의 조항도 받지 않는다
    link(next, area, 1, "대체", null).andExpect(status().isUnprocessableContent());
    link(next, old, 1, "대체", "9").andExpect(status().isUnprocessableContent());
    link(next, area, 1, "관련", "1").andExpect(status().isUnprocessableContent());

    link(next, old, 1, "대체", "1").andExpect(status().isCreated());
    // 대체하는 결정이 승인본이 되기 전에는 대체 예정 — 옛 결정은 유효한 목록에 남는다
    JsonNode before = list("filter", "superseded:ne:전부 대체");
    assertThat(item(before, old).path("superseded").asString()).isEqualTo("대체 예정");
    assertThat(item(before, old).path("replaced_by").get(0).path("planned").asBoolean()).isTrue();
    assertThat(item(before, next).path("replaces").get(0).path("planned").asBoolean()).isTrue();
    assertThat(list("filter", "superseded:eq:대체 예정").path("total").asInt()).isEqualTo(1);

    approve(next, 1);
    JsonNode page = list();
    assertThat(item(page, old).path("superseded").asString()).isEqualTo("일부 대체");
    assertThat(item(page, old).path("replaced_by").get(0).has("planned")).isFalse();
    assertThat(item(page, old).path("replaced_by").get(0).path("no").asString())
        .isEqualTo("DEC-0002");
    assertThat(item(page, old).path("replaced_by").get(0).path("clause").asString()).isEqualTo("1");
    assertThat(item(page, next).path("replaces").get(0).path("no").asString())
        .isEqualTo("DEC-0001");
    assertThat(item(page, next).has("superseded")).isFalse();

    // 남은 조항을 바꾸려는 결정이 아직 제안이면 일부 대체 그대로, 승인되면 전부 대체
    link(other, old, 1, "대체", "2").andExpect(status().isCreated());
    assertThat(item(list(), old).path("superseded").asString()).isEqualTo("일부 대체");
    approve(other, 1);
    assertThat(item(list(), old).path("superseded").asString()).isEqualTo("전부 대체");
    assertThat(list("filter", "superseded:ne:전부 대체").path("total").asInt()).isEqualTo(2);
    assertThat(list("filter", "superseded:eq:전부 대체").path("total").asInt()).isEqualTo(1);
    // 보완은 대체 표시를 세우지 않는다
    link(other, next, 1, "보완", null).andExpect(status().isCreated());
    assertThat(item(list(), next).has("superseded")).isFalse();
    // 저장한 것은 링크뿐이다 — 결정의 값 묶음에 대체 표시가 없다
    assertThat(read(old).path("field_values").has("dec.supersede")).isFalse();

    // 요구가 아닌 기록으로 나간 링크는 관련 요구에 세지 않는다
    link(next, area, 1, "관련", null).andExpect(status().isCreated());
    assertThat(item(list(), next).path("related_requirements")).isEmpty();
  }

  /** 그 결정의 상태를 반려로 하는 고치기 — 나머지는 읽은 그대로(제목만 바꿔 넣을 수 있다) */
  private String rejection(String id, String title) throws Exception {
    int lineId = read(id).path("field_values").path("dcl_lines").get(0).path("line_id").asInt();
    return """
    {"base_version":1,"title":"%s","field_values":{"dec.date":"2026-12-03","dec.owner":"%s",
     "dec.context":"%s 맥락","dec.options":"다른 안","dec.result":"얻는 것과 치르는 것","dec.status":"반려",
     "dcl_lines":[{"line_id":%d,"dcl.no":"1","dcl.text":"첫 조항"}]}}
    """
        .formatted(title, member, read(id).path("title").asString(), lineId);
  }

  @Test
  void 반려는_승인_권한자만_한다_쓰기_권한만으로는_거부한다() throws Exception {
    String target = create("반려할 결정", clause("a", "첫 조항"));
    String withEdit = create("고치며 반려할 결정", clause("a", "첫 조항"));
    Cookie writer = flows.workSession(owner, "writer@example.test", Seeds.ORG_ADMIN_ROLE);
    Cookie approver = flows.workSession(owner, "approver@example.test", Seeds.MEMBER_ROLE);
    flows.grantApprover(postgres, approver, project);

    mvc.perform(flows.put("/api/v1/records/" + target, rejection(target, "반려할 결정"), writer))
        .andExpect(status().isForbidden());
    assertThat(read(target).path("field_values").path("dec.status").asString()).isEqualTo("제안");
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where decision = '거부' and action_id = 'P-BASELINE-CHANGE'"))
        .isOne();

    // 승인 권한만으로는 반려하면서 다른 것을 고치지 못하고, 상태만이면 반려한다
    mvc.perform(flows.put("/api/v1/records/" + withEdit, rejection(withEdit, "제목도 바꾼다"), approver))
        .andExpect(status().isForbidden());
    mvc.perform(flows.put("/api/v1/records/" + target, rejection(target, "반려할 결정"), approver))
        .andExpect(status().isOk());
    assertThat(item(list(), target).path("field_values").path("dec.status").asString())
        .isEqualTo("반려");
    // 둘 다 가진 사람은 고치며 반려할 수 있다
    mvc.perform(flows.put("/api/v1/records/" + withEdit, rejection(withEdit, "제목도 바꾼다"), admin))
        .andExpect(status().isOk());

    // 반려한 결정이 바꾸려던 것은 대체 예정도 아니다
    String old = create("옛 결정", clause("a", "첫 조항"));
    String proposal = create("바꾸려던 결정", clause("a", "첫 조항"));
    link(proposal, old, 1, "대체", null).andExpect(status().isCreated());
    assertThat(item(list(), old).path("superseded").asString()).isEqualTo("대체 예정");
    mvc.perform(flows.put("/api/v1/records/" + proposal, rejection(proposal, "바꾸려던 결정"), approver))
        .andExpect(status().isOk());
    assertThat(item(list(), old).has("superseded")).isFalse();
    assertThat(item(list(), old).path("replaced_by")).isEmpty();
    assertThat(item(list(), proposal).path("replaces")).isEmpty();
  }

  @Test
  void 에이전트_연결은_승인_권한이_있는_계정으로도_반려하지_못한다() throws Exception {
    String target = create("연결이 반려할 결정", clause("a", "첫 조항"));
    RecordUpdate request =
        JsonMapper.builder().build().readValue(rejection(target, "연결이 반려할 결정"), RecordUpdate.class);

    assertThatThrownBy(() -> records.update(connection(), UUID.fromString(target), request, null))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.ACTION_NOT_PERMITTED));
    assertThat(read(target).path("field_values").path("dec.status").asString()).isEqualTo("제안");
  }

  /** 승인 권한이 있는 계정(admin)을 책임 계정으로 하는 연결 주체 */
  private CurrentAccount connection() throws Exception {
    try (var db = DbAccounts.connectAsAdmin(postgres);
        var statement = db.createStatement();
        var row =
            statement.executeQuery(
                "select a.id, a.org_id, l.id, l.mem_id, a.kind from mlaa.account a join mlaa.account_link l"
                    + " on l.org_id = a.org_id and l.acc_id = a.id and l.unlinked_at is null"
                    + " where l.mem_id = '"
                    + member
                    + "'")) {
      assertThat(row.next()).isTrue();
      return CurrentAccount.projectConnection(
          row.getObject(1, UUID.class),
          row.getObject(2, UUID.class),
          row.getObject(3, UUID.class),
          row.getObject(4, UUID.class),
          UUID.fromString("00000000-0000-7000-8000-0000000000e2"),
          row.getString(5));
    }
  }

  @Test
  void 의사결정_관리대장은_대장_표와_결정마다의_본문을_싣는다() throws Exception {
    String old = create("옛 결정", clause("a", "첫 조항"));
    String next = create("새 결정", clause("a", "첫 조항을 바꾼다"));
    approve(old, 1);
    link(next, old, 1, "대체", "1").andExpect(status().isCreated());

    // 대체하는 결정이 아직 제안이면 문서도 대체 예정으로 적는다
    JsonNode planned =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/documents/의사결정 기록").cookie(admin))
                .andExpect(status().isOk()));
    JsonNode plannedRow = planned.path("sections").get(0).path("rows").get(0).path("cells");
    assertThat(plannedRow.path("status").asString()).isEqualTo("승인 · 대체 예정");
    assertThat(plannedRow.path("replaced_by").asString()).isEqualTo("DEC-0002 조항 1(예정)");
    assertThat(planned.path("sections").get(1).path("text").asString())
        .contains("1. 첫 조항 — DEC-0002(으)로 대체 예정")
        .doesNotContain("대체됨");
    approve(next, 1);

    JsonNode document =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/documents/의사결정 기록").cookie(admin))
                .andExpect(status().isOk()));
    assertThat(document.path("form_name").asString()).isEqualTo("의사결정 관리대장");
    assertThat(planned.path("review_copy").asBoolean()).isTrue();
    assertThat(document.path("review_copy").asBoolean()).isFalse();
    assertThat(document.path("summary").path("결정 수").asInt()).isEqualTo(2);
    assertThat(document.path("summary").path("승인된 결정 수").asInt()).isEqualTo(2);
    JsonNode sections = document.path("sections");
    assertThat(sections).hasSize(3);
    JsonNode ledger = sections.get(0);
    assertThat(ledger.path("kind").asString()).isEqualTo("표");
    JsonNode first = ledger.path("rows").get(0).path("cells");
    assertThat(first.path("no").asString()).isEqualTo("DEC-0001");
    assertThat(first.path("status").asString()).isEqualTo("승인 · 전부 대체");
    assertThat(first.path("owner").asString()).isNotBlank();
    assertThat(first.path("replaced_by").asString()).isEqualTo("DEC-0002 조항 1");
    JsonNode body = sections.get(1);
    assertThat(body.path("kind").asString()).isEqualTo("글");
    assertThat(body.path("title").asString()).isEqualTo("DEC-0001 옛 결정");
    assertThat(body.path("text").asString())
        .contains("맥락\n옛 결정 맥락")
        .contains("결정 내용\n1. 첫 조항 — DEC-0002(으)로 대체됨")
        .contains("검토한 대안\n다른 안")
        .contains("이 결정을 대체함: DEC-0002(조항 1)");
    // 사람과 기계를 가르는 표지는 문서 어디에도 없다
    assertThat(document.toString()).doesNotContain("판단 주체").doesNotContain("에이전트");
  }

  @Test
  void 볼_수_없는_프로젝트의_결정_목록은_없는_것으로_답한다() throws Exception {
    create("남이 못 보는 결정", clause("a", "첫 조항"));
    Cookie stranger = flows.ownerSession("other@example.test", "다른 조직");
    mvc.perform(get("/api/v1/projects/" + project + "/decisions").cookie(stranger))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"));
    // 휴지통으로 옮긴 결정은 목록에서 빠진다
    String trashed = create("버릴 결정", clause("a", "첫 조항"));
    mvc.perform(
            flows.write("/api/v1/records/" + trashed + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    assertThat(list().path("total").asInt()).isEqualTo(1);
  }
}
