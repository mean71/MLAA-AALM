package dev.mlaa.foundation.permission;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.DynamicContainer;
import org.junit.jupiter.api.DynamicNode;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * 제품 기본 역할 × 계약의 연산 — 권한 표대로 열리고 막히는지 전수로 본다.
 *
 * <p>기대값은 시험에 적지 않고 실행 때 두 원천에서 읽는다. 역할과 「역할이 허용하는 행위」는 제품 기준 자료가 DB에 넣은 표(조직 없는 역할 · 보관하지 않은 역할 ·
 * 지금 버전의 허용 행위)에서, 연산의 행위는 계약 파일의 {@code x-mlaa-action}에서. 역할마다 그 역할 하나만 가진 계정을 두고(범위는 역할의 범위대로 —
 * 조직 역할은 조직, 프로젝트 역할은 시험 프로젝트, 서비스 역할은 서비스 관리자 계정), 연산마다 그 계정으로 실제로 불러 본다. 행위나 역할이 늘어도 이 코드는 그대로
 * 따라간다.
 *
 * <p>판정 규칙(코드에서 읽은 것):
 *
 * <ul>
 *   <li>「권한 거부」 = 403 {@code action_not_permitted}(행위 판정 — {@code PermissionService.require}, 스프링
 *       보안의 접근 거부도 같은 코드) 또는 404 {@code not_visible}(볼 권한이 없으면 대상이 없는 것과 같은 답 — 기록 · 프로젝트 · 서비스 관리
 *       입구 등, {@code ErrorCode.NOT_VISIBLE}).
 *   <li>그 밖의 답(2xx · 400 · 다른 유형의 404 · 409 · 422 등)은 「권한 거부가 아님」 — 허용 칸은 이것으로 통과한다. 다만 401(세션을
 *       잃음)과 5xx는 판정할 수 없는 답이라 허용 칸에서도 실패로 본다.
 *   <li>본문 검사(요청 본문의 형식 검사)는 컨트롤러에 들어가기 전에 돌아 권한 판정보다 먼저다. 그래서 연산마다 행위가 하나도 없는 시험 역할만 가진 계정(빈 계정)으로
 *       먼저 불러 보고, 거부도 성공도 아닌 실패(400 · 409 · 422 등)가 나면 그 연산은 응답으로 허용 · 거부를 가를 수 없어 뺀다. 빈 계정이
 *       성공(2xx)하면 빼지 않는다 — 거부 칸이 실패로 드러난다.
 *   <li>계약이 겹친 조건을 적은 연산은 그 조건까지 기대값에 넣는다 — 함께 가져야 하는 행위({@code x-mlaa-action-also})를 모두 가진 역할, 적힌
 *       계정 종류({@code x-mlaa-account-kinds})의 계정만 허용으로 기대한다.
 *   <li>프로젝트 범위로만 받은 행위는 경로(또는 본문의 대상)가 시험 프로젝트 안의 자료를 가리키는 연산에서만 허용으로 기대한다 — 판정이 프로젝트 범위 할당을 그
 *       프로젝트에만 통하게 하기 때문이다(조직 단위 연산에서는 거부를 기대).
 * </ul>
 *
 * <p>제외 규칙(연산 이름을 적지 않고 계약 · 표 · 빈 계정의 답으로 거른다 — 실행 때 규칙별 수를 출력한다):
 *
 * <ol>
 *   <li>로그인 없이 부르는 연산(계약의 security가 빈 목록)
 *   <li>행위에 별표가 든 연산(기록 종류마다 행위가 달라 한 행위로 정할 수 없음)
 *   <li>대안 행위가 있는 연산(여러 행위 가운데 하나로 열림)
 *   <li>어느 제품 기본 역할에도 허용되지 않은 행위(자기 자신에 대한 행위 · 로그인 전 행위 등 — 역할로 판정하지 않음)
 *   <li>행위 목록에 없는 행위
 *   <li>시험이 채우지 못하는 경로 변수가 있는 연산
 *   <li>빈 계정에 권한 거부보다 다른 실패가 먼저 나는 연산(상태와 문제 유형별로 센다 — 유형 없는 404는 서버에 그 경로가 없음)
 *   <li>내 자료 모음(경로가 /api/v1/me/ 아래) — 로그인한 사람의 것을 모으는 목록이라 권한은 거부가 아니라 거르기로 나타남
 * </ol>
 *
 * <p>직접 켜기 · 역할 회수 · 위임 · 역할 정의의 흐름은 각자의 시험이 본다. 여기서는 기본 역할 × 끝점의 허용 · 거부만 본다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RoleActionMatrixIntegrationTests {

  private static final Set<String> METHODS = Set.of("get", "post", "put", "patch", "delete");
  private static final String PROBLEMS = "https://mlaa.dev/problems/";
  private static final Pattern LINK = Pattern.compile("/activate#(\\S+)");
  private static final Pattern PATH_VARIABLE = Pattern.compile("\\{([^}]+)}");
  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  /** 무늬가 있는 글 칸에 차례로 맞춰 볼 값 */
  private static final List<String> PATTERN_CANDIDATES =
      List.of("시험", "a", "1", "0".repeat(64), "2026-01-01", "a@example.test", "P-VIEW-META");

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired OperatorBootstrapService bootstrap;

  /** 계약의 연산 하나 */
  private record Operation(String method, String path, JsonNode body) {

    String action() {
      return body.path("x-mlaa-action").asString("");
    }

    String name() {
      return method.toUpperCase(Locale.ROOT) + " " + path;
    }
  }

  /**
   * 제품 기본 역할 하나와 지금 버전의 허용 행위(행위 → 범위).
   *
   * @param roleClass 역할 종류(주인 · 일반 · 승인 전용 · 서비스)
   */
  private record Role(UUID id, String name, String roleClass, Map<String, String> actions) {

    /** 역할의 범위 — 허용 행위의 범위가 하나면 그것, 행위가 없으면 조직, 섞였으면 없음 */
    @Nullable String scope() {
      Set<String> scopes = new LinkedHashSet<>(actions.values());
      if (scopes.isEmpty()) {
        return "조직";
      }
      return scopes.size() == 1 ? scopes.iterator().next() : null;
    }
  }

  /** 응답 하나 — 상태 · 문제 유형 · 설명 */
  private record Answer(int status, String type, String detail) {

    boolean denied() {
      return (status == 403 && type.equals(PROBLEMS + "action_not_permitted"))
          || (status == 404 && type.equals(PROBLEMS + "not_visible"));
    }

    boolean success() {
      return status >= 200 && status < 300;
    }

    @Override
    public String toString() {
      return status + (type.isEmpty() ? "" : " " + type.replace(PROBLEMS, "")) + " " + detail;
    }
  }

  /** 시험 자료 하나를 만든다 */
  @FunctionalInterface
  private interface Maker {
    String make() throws Exception;
  }

  /**
   * 경로 변수 · 본문 칸을 채울 자료.
   *
   * @param inProject 시험 프로젝트 안의 자료인가
   */
  private record Fixture(Maker maker, boolean inProject) {}

  /** 부를 요청 하나 — 만들면서 시험 프로젝트 안의 자료를 가리켰는지 */
  private static final class Call {
    final Map<String, String> query = new LinkedHashMap<>();
    final List<Object> pathValues = new ArrayList<>();
    @Nullable String body;
    boolean inProject;
  }

  private PasskeyFlows flows;
  private JsonNode contract;
  private Cookie owner;
  private String project;
  private String area;
  private UUID emptyRole;
  private int serial;
  private final Map<String, Fixture> fixtures = new HashMap<>();

  // ---------------------------------------------------------------- 원천 읽기

  private List<Operation> operations() throws IOException {
    try (InputStream in = getClass().getResourceAsStream("/openapi/mlaa.json")) {
      assertThat(in).as("계약 파일").isNotNull();
      contract = JSON.readTree(in);
    }
    List<Operation> out = new ArrayList<>();
    for (Map.Entry<String, JsonNode> path : contract.path("paths").properties()) {
      for (Map.Entry<String, JsonNode> method : path.getValue().properties()) {
        if (METHODS.contains(method.getKey())) {
          out.add(new Operation(method.getKey(), path.getKey(), method.getValue()));
        }
      }
    }
    return out;
  }

  /** 제품 기본 역할 — 조직 없는 역할, 보관하지 않은 것, 지금 버전의 허용 행위 */
  private List<Role> productRoles() throws SQLException {
    Map<UUID, Role> roles = new LinkedHashMap<>();
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement()) {
      try (ResultSet rows =
          statement.executeQuery(
              """
              select r.id, v.name, r.class from mlaa.access_role r
                join mlaa.access_role_version v on v.role_id = r.id and v.ver = r.cur_ver
               where r.org_id is null and r.archived_at is null
               order by r.id
              """)) {
        while (rows.next()) {
          UUID id = rows.getObject(1, UUID.class);
          roles.put(id, new Role(id, rows.getString(2), rows.getString(3), new TreeMap<>()));
        }
      }
      try (ResultSet rows =
          statement.executeQuery(
              """
              select a.role_id, a.action_id, a.scope from mlaa.role_allowed_action a
                join mlaa.access_role r on r.id = a.role_id and a.ver = r.cur_ver
               where r.org_id is null and r.archived_at is null
              """)) {
        while (rows.next()) {
          Role role = roles.get(rows.getObject(1, UUID.class));
          if (role != null) {
            role.actions().put(rows.getString(2), rows.getString(3));
          }
        }
      }
    }
    return new ArrayList<>(roles.values());
  }

  private Set<String> actionIds() throws SQLException {
    Set<String> ids = new LinkedHashSet<>();
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement();
        ResultSet rows = statement.executeQuery("select id from mlaa.action")) {
      while (rows.next()) {
        ids.add(rows.getString(1));
      }
    }
    return ids;
  }

  private String text(String sql) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement();
        ResultSet rows = statement.executeQuery(sql)) {
      return rows.next() ? String.valueOf(rows.getObject(1)) : "";
    }
  }

  // ---------------------------------------------------------------- 시험 세계

  private String id(MockHttpServletRequestBuilder request) throws Exception {
    return flows.body(mvc.perform(request).andExpect(status().isCreated())).path("id").asString();
  }

  private String me(Cookie session) throws Exception {
    return flows
        .body(mvc.perform(request(HttpMethod.GET, "/api/v1/me").cookie(session)))
        .path("id")
        .asString();
  }

  private String newRecord() throws Exception {
    return id(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            """
            {"kind":"요구","title":"대상 요구 %d","field_values":{"req.class":"기능","req.status":"후보",
             "req.group":"%s","req.order":%d}}
            """
                .formatted(++serial, area, serial),
            owner));
  }

  private String newMember() throws Exception {
    int n = ++serial;
    return id(
        flows.write(
            "/api/v1/org/members",
            "{\"name\":\"대상 구성원 %d\",\"email\":\"target-%d@example.test\"}".formatted(n, n),
            owner));
  }

  /** 연결하지 않은 업무 계정 — 행위가 없는 빈 역할 하나만 */
  private String newAccount() throws Exception {
    return id(
        flows.write(
            "/api/v1/org/accounts",
            "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}]}".formatted(emptyRole),
            owner));
  }

  private String newRoleGrant() throws Exception {
    return text("select id from mlaa.role_grant where subject_id = '" + newAccount() + "'");
  }

  private String newActivationCode() throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/accounts/" + newAccount() + "/link",
                        "{\"member_id\":\"" + newMember() + "\"}",
                        owner))
                .andExpect(status().isCreated()))
        .path("activation_code_id")
        .asString();
  }

  private String newTeam() throws Exception {
    return id(flows.write("/api/v1/org/teams", "{\"name\":\"대상 팀 " + ++serial + "\"}", owner));
  }

  private String newMembership() throws Exception {
    return id(
        flows.write(
            "/api/v1/org/teams/" + newTeam() + "/memberships",
            "{\"member_id\":\"" + newMember() + "\"}",
            owner));
  }

  /** 조직이 만든 역할 하나(시험 자료 — 권한 설정 화면에서 만들 역할을 대신한다) */
  private String newRole() throws Exception {
    UUID role = UUID.randomUUID();
    orgRole(role, "대상 역할 " + ++serial, "P-VIEW-META");
    return role.toString();
  }

  private void orgRole(UUID role, String name, String actions) throws SQLException {
    Seeds.run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver)
          select '%1$s', org_id, '일반', 1 from mlaa.project where id = '%2$s';
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
          select '%1$s', 1, org_id, '%3$s', now(), '없음' from mlaa.access_role where id = '%1$s';
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
          select '%1$s', 1, a.id, r.org_id, '조직', '일반', a.class
          from mlaa.action a, mlaa.access_role r
          where r.id = '%1$s' and a.id = any(string_to_array('%4$s', ','));
        """
            .formatted(role, project, name, actions));
  }

  /** 계정에 직접 켠 권한 하나 — 소유자 계정이 승인을 받아 켠다 */
  private String newActionGrant() throws Exception {
    String subject = newAccount();
    Map<String, Object> inputs = new LinkedHashMap<>();
    inputs.put("subject_id", subject);
    inputs.put("action_id", "P-PROJECT-CREATE");
    inputs.put("scope_kind", "조직");
    inputs.put("scope_prj_id", null);
    String approval = flows.managementApproval(owner, "직접 허용", null, null, inputs);
    return id(
        flows.write(
            "/api/v1/org/action-grants",
            "{\"subject_id\":\"%s\",\"action_id\":\"P-PROJECT-CREATE\",\"scope_kind\":\"조직\",\"approval_id\":\"%s\"}"
                .formatted(subject, approval),
            owner));
  }

  /** WBS 작업 하나 — 작업 의존 · 작업 상태가 받는 종류 */
  private String newWork() throws Exception {
    int n = ++serial;
    return id(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            ("{\"kind\":\"WBS 요소\",\"title\":\"대상 작업 %d\",\"field_values\":"
                    + "{\"wbs.name\":\"대상 작업 %d\",\"wbs.done\":\"끝\",\"wbs.level\":\"작업 패키지\",\"wbs.order\":%d}}")
                .formatted(n, n, n),
            owner));
  }

  /** 결정 요청 하나 — 닫기가 받는 종류 */
  private String newJudgmentItem() throws Exception {
    int n = ++serial;
    return id(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            """
            {"kind":"결정 요청","title":"대상 물음 %1$d","field_values":{"ji.question":"대상 물음 %1$d",
             "ji.class":"화면","ji.kind":"제품 동작","ji.reco":2,
             "opt_lines":[{"client_line_key":"o1","opt.name":"둔다","opt.effect":"바로 낸다"},
                          {"client_line_key":"o2","opt.name":"두지 않는다","opt.effect":"문서 보기에서 낸다"}],
             "jb_lines":[{"client_line_key":"b1","jb.text":"로그를 봤다","jb.mark":"확인함"}]}}
            """
                .formatted(n),
            owner));
  }

  /** 테이블 하나 — 테이블 상세가 받는 종류(일괄 쓰기로 만든다) */
  private String newTable() throws Exception {
    UUID table = Ids.next();
    int n = ++serial;
    MockHttpServletResponse response =
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/records:batch",
                    """
                    {"mode":"전부 아니면 없음","items":[{"op":"만들기","client_key":"%1$s","record_id":"%1$s",
                     "kind":"테이블","title":"대상 표 %2$d","description":"대상 표의 정의",
                     "field_values":{"tbl.lname":"대상 표 %2$d","tbl.type":"기본","tbl.view":"둘 다","tbl.subject":"대상"}}]}
                    """
                        .formatted(table, n),
                    owner))
            .andReturn()
            .getResponse();
    assertThat(response.getStatus())
        .as(response.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(201);
    return table.toString();
  }

  private String newChangeRequest() throws Exception {
    return id(
        flows.write(
            "/api/v1/projects/" + project + "/change-requests",
            """
            {"reason":"문구를 다듬는다","targets":[{"target_id":"%s","seen_ver":1,
             "changes":[{"path":{"field":"title"},"new_value":"고친 제목"}]}]}
            """
                .formatted(newRecord()),
            owner));
  }

  private String newTraceLink() throws Exception {
    return id(
        flows.write(
            "/api/v1/trace-links",
            "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\",\"reason\":\"함께 본다\"}"
                .formatted(newRecord(), newRecord()),
            owner));
  }

  /** 경로 변수(앞 마디/이름 또는 이름)와 본문 칸(이름)을 채울 자료 */
  private void fixtures() {
    fixtures.put("project_id", new Fixture(() -> project, true));
    fixtures.put("scope_prj_id", new Fixture(() -> project, true));
    fixtures.put("scope_project_id", new Fixture(() -> project, true));
    fixtures.put("record_id", new Fixture(this::newRecord, true));
    fixtures.put("target_id", new Fixture(this::newRecord, true));
    fixtures.put("from_id", new Fixture(this::newRecord, true));
    fixtures.put("to_id", new Fixture(this::newRecord, true));
    fixtures.put("change_request_id", new Fixture(this::newChangeRequest, true));
    fixtures.put("trace_link_id", new Fixture(this::newTraceLink, true));
    fixtures.put("account_id", new Fixture(this::newAccount, false));
    fixtures.put("subject_id", new Fixture(this::newAccount, false));
    fixtures.put("member_id", new Fixture(this::newMember, false));
    fixtures.put("code_id", new Fixture(this::newActivationCode, false));
    fixtures.put("team_id", new Fixture(this::newTeam, false));
    fixtures.put("membership_id", new Fixture(this::newMembership, false));
    fixtures.put("role_id", new Fixture(this::newRole, false));
    fixtures.put("role-grants/grant_id", new Fixture(this::newRoleGrant, false));
    fixtures.put("action-grants/grant_id", new Fixture(this::newActionGrant, false));
    fixtures.put("form", new Fixture(() -> "요구사항 정의서", true));
    // 기록 종류가 정해진 연산 — 경로의 다음 마디로 종류를 고른다
    fixtures.put("record_id/table-detail", new Fixture(this::newTable, true));
    fixtures.put("record_id/dependencies", new Fixture(this::newWork, true));
    fixtures.put("record_id/work-status", new Fixture(this::newWork, true));
    fixtures.put("record_id/judgment-close", new Fixture(this::newJudgmentItem, true));
    fixtures.put("before_id", new Fixture(this::newWork, true));
  }

  /** 경로 변수를 채울 자료 — 앞 마디/이름, 이름/다음 마디, 이름 차례로 */
  private @Nullable Fixture pathFixture(String path, String variable) {
    String marker = "{" + variable + "}";
    int at = path.indexOf(marker);
    String before = path.substring(0, Math.max(0, at - 1));
    String segment = before.substring(before.lastIndexOf('/') + 1);
    String after = path.substring(at + marker.length());
    String next = after.startsWith("/") ? after.substring(1).split("/", -1)[0] : "";
    for (String key : List.of(segment + "/" + variable, variable + "/" + next, variable)) {
      Fixture fixture = fixtures.get(key);
      if (fixture != null) {
        return fixture;
      }
    }
    return null;
  }

  private @Nullable JsonNode pathParameter(Operation op, String variable) {
    for (JsonNode parameter : op.body().path("parameters")) {
      JsonNode resolved = resolve(parameter);
      if (resolved.path("in").asString("").equals("path")
          && resolved.path("name").asString("").equals(variable)) {
        return resolved;
      }
    }
    return null;
  }

  /** 채우지 못하는 경로 변수 — 자료도 없고 정해진 값 목록도 없는 것 */
  private List<String> unfillable(Operation op) {
    List<String> out = new ArrayList<>();
    Matcher matcher = PATH_VARIABLE.matcher(op.path());
    while (matcher.find()) {
      String variable = matcher.group(1);
      JsonNode parameter = pathParameter(op, variable);
      boolean listed = parameter != null && parameter.path("schema").path("enum").isArray();
      if (pathFixture(op.path(), variable) == null && !listed) {
        out.add(variable);
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- 요청 만들기

  private JsonNode resolve(JsonNode node) {
    JsonNode current = node;
    while (current.has("$ref")) {
      JsonNode target = contract;
      for (String part : current.path("$ref").asString().substring(2).split("/", -1)) {
        target = target.path(part.replace("~1", "/").replace("~0", "~"));
      }
      current = target;
    }
    return current;
  }

  private String type(JsonNode schema) {
    JsonNode type = schema.path("type");
    if (type.isArray()) {
      for (JsonNode one : type) {
        if (!one.asString().equals("null")) {
          return one.asString();
        }
      }
    }
    if (type.isString()) {
      return type.asString();
    }
    return schema.has("properties") ? "object" : "string";
  }

  /** 계약의 꼴에 맞는 가장 작은 값 — 꼭 있어야 하는 칸만, 대상 ID는 시험 자료로 */
  private JsonNode sample(JsonNode raw, String name, Call call, int depth) throws Exception {
    JsonNode schema = resolve(raw);
    if (schema.has("allOf")) {
      ObjectNode merged = NODES.objectNode();
      ObjectNode properties = merged.putObject("properties");
      ArrayNode required = merged.putArray("required");
      for (JsonNode part : schema.path("allOf")) {
        JsonNode one = resolve(part);
        for (Map.Entry<String, JsonNode> p : one.path("properties").properties()) {
          properties.set(p.getKey(), p.getValue());
        }
        one.path("required").forEach(required::add);
      }
      merged.put("type", "object");
      schema = merged;
    }
    for (String choice : List.of("oneOf", "anyOf")) {
      if (schema.has(choice)) {
        for (JsonNode option : schema.path(choice)) {
          if (!type(resolve(option)).equals("null")) {
            return sample(option, name, call, depth);
          }
        }
      }
    }
    if (schema.has("const")) {
      return schema.path("const");
    }
    if (schema.path("enum").isArray() && !schema.path("enum").isEmpty()) {
      return schema.path("enum").get(0);
    }
    return switch (type(schema)) {
      case "object" -> {
        ObjectNode out = NODES.objectNode();
        if (depth < 6) {
          for (JsonNode key : schema.path("required")) {
            JsonNode property = schema.path("properties").path(key.asString());
            out.set(
                key.asString(),
                sample(
                    property.isMissingNode() ? NODES.objectNode() : property,
                    key.asString(),
                    call,
                    depth + 1));
          }
        }
        yield out;
      }
      case "array" -> {
        ArrayNode out = NODES.arrayNode();
        for (int i = 0; i < schema.path("minItems").asInt(0); i++) {
          out.add(sample(schema.path("items"), name, call, depth + 1));
        }
        yield out;
      }
      case "integer", "number" -> {
        long value = Math.max(1, schema.path("minimum").asLong(1));
        if (schema.has("maximum")) {
          value = Math.min(value, schema.path("maximum").asLong());
        }
        yield NODES.numberNode(value);
      }
      case "boolean" -> NODES.booleanNode(false);
      default -> NODES.stringNode(string(schema, name, call));
    };
  }

  private String string(JsonNode schema, String name, Call call) throws Exception {
    String format = schema.path("format").asString("");
    if (format.equals("uuid")) {
      Fixture fixture = fixtures.get(name);
      if (fixture == null) {
        return UUID.randomUUID().toString();
      }
      call.inProject |= fixture.inProject();
      return fixture.maker().make();
    }
    if (format.equals("date-time")) {
      return "2026-01-01T00:00:00Z";
    }
    if (format.equals("date")) {
      return "2026-01-01";
    }
    if (format.equals("email")) {
      return "target-" + ++serial + "@example.test";
    }
    String value = "시험";
    if (schema.has("pattern")) {
      try {
        Pattern pattern = Pattern.compile(schema.path("pattern").asString());
        value =
            PATTERN_CANDIDATES.stream()
                .filter(c -> pattern.matcher(c).find())
                .findFirst()
                .orElse(value);
      } catch (PatternSyntaxException e) {
        // 자바 정규식으로 읽지 못하는 무늬 — 기본 값으로 둔다
      }
    }
    int min = schema.path("minLength").asInt(0);
    StringBuilder padded = new StringBuilder(value);
    while (padded.length() < min) {
      padded.append('가');
    }
    int max = schema.path("maxLength").asInt(Integer.MAX_VALUE);
    return padded.length() > max ? padded.substring(0, max) : padded.toString();
  }

  /** 연산 하나를 부를 요청 — 부를 때마다 새 시험 자료로 */
  private Call call(Operation op) throws Exception {
    Call call = new Call();
    Matcher matcher = PATH_VARIABLE.matcher(op.path());
    while (matcher.find()) {
      String variable = matcher.group(1);
      Fixture fixture = pathFixture(op.path(), variable);
      if (fixture != null) {
        call.inProject |= fixture.inProject();
        call.pathValues.add(fixture.maker().make());
      } else {
        JsonNode parameter = pathParameter(op, variable);
        call.pathValues.add(
            parameter == null ? "" : parameter.path("schema").path("enum").get(0).asString());
      }
    }
    for (JsonNode raw : op.body().path("parameters")) {
      JsonNode parameter = resolve(raw);
      if (parameter.path("in").asString("").equals("query")
          && parameter.path("required").asBoolean(false)) {
        String name = parameter.path("name").asString();
        call.query.put(name, sample(parameter.path("schema"), name, call, 0).asString());
      }
    }
    JsonNode schema = op.body().path("requestBody").path("content").path("application/json");
    if (!schema.isMissingNode()) {
      call.body = JSON.writeValueAsString(sample(schema.path("schema"), "", call, 0));
    }
    return call;
  }

  private Answer perform(Operation op, Call call, Cookie session) throws Exception {
    MockHttpServletRequestBuilder builder =
        request(
                HttpMethod.valueOf(op.method().toUpperCase(Locale.ROOT)),
                op.path(),
                call.pathValues.toArray())
            .with(csrf())
            .cookie(session);
    if (!op.method().equals("get")) {
      builder.header("Idempotency-Key", UUID.randomUUID().toString());
    }
    call.query.forEach(builder::param);
    if (call.body != null) {
      builder.contentType(MediaType.APPLICATION_JSON).content(call.body);
    }
    MockHttpServletResponse response = mvc.perform(builder).andReturn().getResponse();
    String text = response.getContentAsString(StandardCharsets.UTF_8);
    String type = "";
    String detail = "";
    if (response.getStatus() >= 400 && text.startsWith("{")) {
      JsonNode problem = JSON.readTree(text);
      type = problem.path("type").asString("");
      detail = problem.path("detail").asString("");
    }
    return new Answer(response.getStatus(), type, detail);
  }

  // ---------------------------------------------------------------- 계정

  private String serviceAdminCode() {
    String body =
        outbox.messages().stream()
            .filter(m -> m.body().contains("/activate#"))
            .reduce((a, b) -> b)
            .orElseThrow()
            .body();
    Matcher matcher = LINK.matcher(body);
    assertThat(matcher.find()).isTrue();
    return matcher.group(1);
  }

  /** 역할 하나만 가진 계정 — 범위는 역할의 범위대로 */
  private Cookie holder(Role role, Cookie serviceAdmin) throws Exception {
    String email = "role-" + role.id().toString().substring(24) + "@example.test";
    String scope = role.scope();
    assertThat(scope).as(role.name() + "의 범위가 하나로 정해진다").isNotNull();
    String roleClass = role.roleClass();
    if ("주인".equals(roleClass)) {
      // 소유자 계정은 가입이 그 역할을 조직 범위로 붙인다
      assertThat(
              text(
                  "select count(*) from mlaa.role_grant where subject_id = '"
                      + me(owner)
                      + "' and role_id = '"
                      + role.id()
                      + "'"))
          .isEqualTo("1");
      return owner;
    }
    if ("서비스".equals(roleClass)) {
      return serviceAdmin;
    }
    if ("승인 전용".equals(roleClass)) {
      // 승인 전용 역할은 발급에 붙이지 않는다 — 빈 역할로 발급한 계정에 할당 줄을 넣는다(시험 준비)
      Cookie session =
          flows.workSession(
              owner, email, "[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}]".formatted(emptyRole));
      Seeds.run(
          postgres,
          """
          insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id,
            basis_kind, at, same_person, role_class, subject_kind)
          select gen_random_uuid(), a.id, r.id, r.cur_ver, '%2$s', %3$s, a.org_id,
            '명시 할당', now(), false, r.class, '작업'
            from mlaa.account a, mlaa.access_role r where a.id = '%4$s' and r.id = '%1$s';
          update mlaa.organization set auth_ver = auth_ver + 1
           where id = (select org_id from mlaa.account where id = '%4$s');
          """
              .formatted(
                  role.id(),
                  scope,
                  "프로젝트".equals(scope) ? "'" + project + "'" : "null",
                  me(session)));
      return session;
    }
    return flows.workSession(
        owner,
        email,
        "프로젝트".equals(scope)
            ? "[{\"role_id\":\"%s\",\"scope_kind\":\"프로젝트\",\"scope_project_id\":\"%s\"}]"
                .formatted(role.id(), project)
            : "[{\"role_id\":\"%s\",\"scope_kind\":\"%s\"}]".formatted(role.id(), scope));
  }

  // ---------------------------------------------------------------- 시험

  @TestFactory
  @Timeout(value = 10, unit = TimeUnit.MINUTES)
  Stream<DynamicNode> 제품_기본_역할마다_계약의_연산이_권한_표대로_열리고_막힌다() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());

    // 원천 둘 — 권한 표(DB)와 계약
    List<Role> roles = productRoles();
    Set<String> actions = actionIds();
    List<Operation> operations = operations();
    Set<String> held = new LinkedHashSet<>();
    roles.forEach(r -> held.addAll(r.actions().keySet()));

    // 시험 세계 — 소유자 · 시험 프로젝트 · 빈 역할 · 서비스 관리자
    owner = flows.ownerSession("owner@example.test", "권한 표 조직");
    project = id(flows.write("/api/v1/projects", "{\"name\":\"권한 표 프로젝트\"}", owner));
    area = flows.functionArea(owner, project);
    emptyRole = UUID.randomUUID();
    orgRole(emptyRole, "빈 시험 역할", "");
    fixtures();
    Cookie probe =
        flows.workSession(
            owner,
            "probe@example.test",
            "[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}]".formatted(emptyRole));
    outbox.clear();
    bootstrap.run(new BootstrapRequest("MLAA 운영", "운영 담당", "ops@example.test", false));
    String code = serviceAdminCode();
    flows.verifyEmailForActivation(code);
    Cookie serviceAdmin = flows.login(flows.registerPasskey(code));

    Map<Role, Cookie> holders = new LinkedHashMap<>();
    Map<Role, String> kinds = new HashMap<>();
    for (Role role : roles) {
      Cookie roleSession = holder(role, serviceAdmin);
      holders.put(role, roleSession);
      kinds.put(role, text("select kind from mlaa.account where id = '" + me(roleSession) + "'"));
    }

    // 거르기 — 규칙마다 뺀 연산
    Map<String, List<String>> excluded = new LinkedHashMap<>();
    List<Operation> targets = new ArrayList<>();
    for (Operation op : operations) {
      String reason = exclusion(op, held, actions);
      if (reason == null) {
        Answer answer = perform(op, call(op), probe);
        if (!answer.denied() && !answer.success()) {
          reason =
              "7. 빈 계정에 권한 거부보다 다른 실패가 먼저 남("
                  + (answer.status() + " " + answer.type().replace(PROBLEMS, "")).strip()
                  + ")";
        }
      }
      if (reason == null) {
        targets.add(op);
      } else {
        excluded.computeIfAbsent(reason, k -> new ArrayList<>()).add(op.name() + " " + op.action());
      }
    }

    int excludedCount = excluded.values().stream().mapToInt(List::size).sum();
    StringBuilder report = new StringBuilder();
    report.append(
        "권한 표: 역할 %d · 행위 %d · 연산 %d — 대상 %d · 제외 %d · (역할 × 연산) 시험 %d%n"
            .formatted(
                roles.size(),
                actions.size(),
                operations.size(),
                targets.size(),
                excludedCount,
                targets.size() * roles.size()));
    excluded.forEach((reason, ops) -> {
      report.append("  제외 ").append(reason).append(": ").append(ops.size()).append('\n');
      ops.forEach(op -> report.append("    ").append(op).append('\n'));
    });
    System.out.print(report);

    List<DynamicNode> nodes = new ArrayList<>();
    for (Operation op : targets) {
      List<DynamicTest> cells = new ArrayList<>();
      // 거부 칸을 먼저 — 허용 칸의 쓰기가 다른 칸의 자료를 바꾸지 않게 칸마다 새 자료로 부른다
      for (boolean allowSide : new boolean[] {false, true}) {
        for (Role role : roles) {
          Cookie session = holders.get(role);
          String scope = grantedScope(role, op, kinds.get(role));
          if ((scope != null) != allowSide) {
            continue;
          }
          cells.add(
              DynamicTest.dynamicTest(
                  role.name() + (allowSide ? " — 허용" : " — 거부"),
                  () -> {
                    Call call = call(op);
                    boolean expected = scope != null && (!scope.equals("프로젝트") || call.inProject);
                    Answer answer = perform(op, call, session);
                    String cell =
                        "%s × %s(%s) — 표: %s, 답: %s"
                            .formatted(
                                role.name(),
                                op.name(),
                                op.action(),
                                expected ? "허용" : "거부",
                                answer);
                    if (expected) {
                      assertThat(
                              answer.denied() || answer.status() == 401 || answer.status() >= 500)
                          .as(cell)
                          .isFalse();
                    } else {
                      assertThat(answer.denied()).as(cell).isTrue();
                    }
                  }));
        }
      }
      nodes.add(DynamicContainer.dynamicContainer(op.name() + " " + op.action(), cells));
    }
    return nodes.stream();
  }

  /**
   * 역할이 그 연산을 받는 범위 — 받지 못하면 없음. 계약이 겹친 조건을 적은 연산은 그 조건까지 본다: 함께 가져야 하는 행위({@code
   * x-mlaa-action-also})를 모두 가졌는지, 계정 종류({@code x-mlaa-account-kinds})가 맞는지. 범위가 섞이면 좁은 쪽(프로젝트)으로
   * 본다.
   */
  private static @Nullable String grantedScope(Role role, Operation op, String accountKind) {
    String scope = role.actions().get(op.action());
    if (scope == null) {
      return null;
    }
    for (JsonNode also : op.body().path("x-mlaa-action-also")) {
      String other = role.actions().get(also.asString());
      if (other == null) {
        return null;
      }
      if (other.equals("프로젝트")) {
        scope = other;
      }
    }
    JsonNode kindsAllowed = op.body().path("x-mlaa-account-kinds");
    if (!kindsAllowed.isEmpty()) {
      boolean matches = false;
      for (JsonNode kind : kindsAllowed) {
        matches |= kind.asString().equals(accountKind);
      }
      if (!matches) {
        return null;
      }
    }
    return scope;
  }

  /** 계약 · 표만으로 정하는 제외 규칙(1 ~ 6) — 해당 없으면 없음 */
  private @Nullable String exclusion(Operation op, Set<String> held, Set<String> actions) {
    JsonNode security = op.body().path("security");
    if (security.isArray() && security.isEmpty()) {
      return "1. 로그인 없이 부르는 연산";
    }
    if (op.action().contains("*")) {
      return "2. 행위에 별표가 든 연산";
    }
    if (!op.body().path("x-mlaa-action-alternatives").isEmpty()) {
      return "3. 대안 행위가 있는 연산";
    }
    if (!actions.contains(op.action())) {
      return "5. 행위 목록에 없는 행위";
    }
    if (!held.contains(op.action())) {
      return "4. 어느 제품 기본 역할에도 허용되지 않은 행위";
    }
    if (op.path().startsWith("/api/v1/me/")) {
      return "8. 내 자료 모음(경로가 /api/v1/me/ 아래 — 권한은 거부가 아니라 목록 거르기로 나타남)";
    }
    List<String> missing = unfillable(op);
    if (!missing.isEmpty()) {
      return "6. 시험이 채우지 못하는 경로 변수 " + missing;
    }
    return null;
  }
}
