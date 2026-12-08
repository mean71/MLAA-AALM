package dev.mlaa.foundation.permission;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 권한 설정 — 행위 사전, 역할 만들기 · 고치기(새 버전) · 보관 · 되살리기와 저장 전 영향 미리 보기.
 *
 * <p>줄마다 허용과 거부를 짝으로 본다: 담는 울타리(만드는 사람이 남에게 줄 수 있는 것만 · 소유자는 막힘 없음), 승인 행위의 자리, 따름, 이름 겹침, 패스키 승인의
 * 묶음, 받은 사람이 있을 때의 영향 지문, 넘치는 할당, 자기가 받은 역할을 넓힐 때의 표지.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RoleDefinitionIntegrationTests {
  @Autowired MockMvc mvc;
  @Autowired org.testcontainers.postgresql.PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie member;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "권한 설정 조직");
    member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"역할 시험\"}", owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  // ---------------------------------------------------------------- 도우미

  private static List<String> list(String csv) {
    return csv.isEmpty() ? List.of() : Arrays.stream(csv.split(",")).sorted().toList();
  }

  /** 서버가 승인에 묶는 입력과 같은 열쇠 */
  private static Map<String, Object> inputs(
      @Nullable String roleId,
      @Nullable Integer baseVersion,
      String name,
      String roleClass,
      String scope,
      String allowed,
      String grantable,
      @Nullable String fingerprint) {
    Map<String, Object> inputs = new HashMap<>();
    inputs.put("allowed_actions", list(allowed));
    inputs.put("base_version", baseVersion);
    inputs.put("grantable_actions", list(grantable));
    inputs.put("impact_fingerprint", fingerprint);
    inputs.put("name", name);
    inputs.put("role_class", roleClass);
    inputs.put("role_id", roleId);
    inputs.put("scope_kind", scope);
    return inputs;
  }

  private static String array(String csv) {
    return JSON.writeValueAsString(list(csv));
  }

  private String createBody(
      String name,
      String roleClass,
      String scope,
      String allowed,
      String grantable,
      @Nullable String approval) {
    return "{\"name\":\"%s\",\"role_class\":\"%s\",\"scope_kind\":\"%s\",\"allowed_actions\":%s,\"grantable_actions\":%s%s}"
        .formatted(
            name,
            roleClass,
            scope,
            array(allowed),
            array(grantable),
            approval == null ? "" : ",\"approval_id\":\"" + approval + "\"");
  }

  private ResultActions create(
      Cookie session, String name, String roleClass, String scope, String allowed, String grantable)
      throws Exception {
    String approval =
        flows.managementApproval(
            session,
            "권한 역할",
            null,
            null,
            inputs(null, null, name, roleClass, scope, allowed, grantable, null));
    return mvc.perform(
        flows.write(
            "/api/v1/org/roles",
            createBody(name, roleClass, scope, allowed, grantable, approval),
            session));
  }

  private String created(
      Cookie session, String name, String scope, String allowed, String grantable)
      throws Exception {
    return flows
        .body(
            create(session, name, "일반", scope, allowed, grantable).andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private JsonNode preview(
      Cookie session, String roleId, int version, String allowed, String grantable)
      throws Exception {
    return flows.body(
        mvc.perform(
                flows.write(
                    "/api/v1/org/roles/impact-preview",
                    "{\"role_id\":\"%s\",\"base_version\":%d,\"allowed_actions\":%s,\"grantable_actions\":%s}"
                        .formatted(roleId, version, array(allowed), array(grantable)),
                    session))
            .andExpect(responseSchema("post", "/api/v1/org/roles/impact-preview", 200)));
  }

  private ResultActions update(
      Cookie session,
      String roleId,
      int version,
      String name,
      String scope,
      String allowed,
      String grantable,
      @Nullable String fingerprint)
      throws Exception {
    String approval =
        flows.managementApproval(
            session,
            "권한 역할",
            roleId,
            null,
            inputs(roleId, version, name, "일반", scope, allowed, grantable, fingerprint));
    return mvc.perform(
        flows.put(
            "/api/v1/org/roles/" + roleId,
            "{\"base_version\":%d,\"allowed_actions\":%s,\"grantable_actions\":%s,\"approval_id\":\"%s\"%s}"
                .formatted(
                    version,
                    array(allowed),
                    array(grantable),
                    approval,
                    fingerprint == null ? "" : ",\"impact_fingerprint\":\"" + fingerprint + "\""),
            session));
  }

  private String me(Cookie session) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString();
  }

  private String give(Cookie granter, Cookie subject, String roleId, @Nullable String prj)
      throws Exception {
    String body =
        "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":%d,\"scope_kind\":\"%s\"%s}"
            .formatted(
                me(subject),
                roleId,
                version(roleId),
                prj == null ? "조직" : "프로젝트",
                prj == null ? "" : ",\"scope_prj_id\":\"" + prj + "\"");
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/role-grants", flows.grantWithApproval(body, granter), granter))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private int version(String roleId) throws Exception {
    return (int)
        Seeds.count(postgres, "select cur_ver from mlaa.access_role where id = '" + roleId + "'");
  }

  private JsonNode role(Cookie session, String roleId, boolean archived) throws Exception {
    JsonNode page =
        flows.body(
            mvc.perform(
                    get("/api/v1/org/roles" + (archived ? "?include_archived=true" : ""))
                        .cookie(session))
                .andExpect(responseSchema("/api/v1/org/roles")));
    for (JsonNode item : page.path("items")) {
      if (item.path("id").asString().equals(roleId)) {
        return item;
      }
    }
    return JSON.missingNode();
  }

  private static void unprocessable(ResultActions result, String field) throws Exception {
    result
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value(field));
  }

  // ---------------------------------------------------------------- 행위 사전

  @Test
  void 행위_사전은_로그인한_누구나_이름_묶음_풀이_차례로_읽고_역할에_담을_수_있는_것은_35다() throws Exception {
    JsonNode all =
        flows.body(
            mvc.perform(get("/api/v1/actions").cookie(member))
                .andExpect(responseSchema("/api/v1/actions")));
    assertThat(all.path("total").asInt()).isEqualTo(61);
    JsonNode assignable =
        flows.body(
            mvc.perform(get("/api/v1/actions?assignable=true").cookie(member))
                .andExpect(status().isOk()));
    assertThat(assignable.path("total").asInt()).isEqualTo(35);
    List<Integer> orders = new ArrayList<>();
    for (JsonNode item : assignable.path("items")) {
      orders.add(item.path("order").asInt());
      assertThat(item.path("summary").asString()).isNotBlank();
      assertThat(item.path("name").asString()).doesNotContain("P-");
    }
    assertThat(orders).isSorted().hasSize(35);
    JsonNode req = assignable.path("items").get(2);
    assertThat(req.path("id").asString()).isEqualTo("P-REQ");
    assertThat(req.path("requires").get(0).asString()).isEqualTo("P-VIEW-CONTENT");
    assertThat(req.path("scope_kinds").toString()).isEqualTo("[\"프로젝트\"]");
    mvc.perform(get("/api/v1/actions")).andExpect(status().isUnauthorized());
  }

  // ---------------------------------------------------------------- 만들기

  @Test
  void 소유자는_세부_권한_배열로_역할을_만들고_목록에_받은_수와_함께_보인다() throws Exception {
    String id =
        created(owner, "요구 담당", "프로젝트", "P-REQ,P-VIEW-CONTENT,P-VIEW-META", "P-VIEW-CONTENT");
    JsonNode item = role(owner, id, false);
    assertThat(item.path("version").asInt()).isEqualTo(1);
    assertThat(item.path("scope_kind").asString()).isEqualTo("프로젝트");
    assertThat(item.path("grant_count").asInt()).isZero();
    assertThat(item.path("editable").asBoolean()).isTrue();
    assertThat(item.path("product_role").asBoolean()).isFalse();
    assertThat(item.path("grantable_actions").toString()).isEqualTo("[\"P-VIEW-CONTENT\"]");
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-ROLE-WRITE' and decision = '허용'"
                    + " and target_id = '"
                    + id
                    + "'"))
        .isEqualTo(1);
    // 제품 기본 역할은 고칠 수 없다고 보인다
    assertThat(
            role(owner, Seeds.PROJECT_MEMBER_ROLE.toString(), false).path("editable").asBoolean())
        .isFalse();
  }

  @Test
  void 같은_요청_키로_다시_보내면_같은_역할이고_줄이_늘지_않는다() throws Exception {
    String approval =
        flows.managementApproval(
            owner,
            "권한 역할",
            null,
            null,
            inputs(null, null, "재시도", "일반", "조직", "P-TEAM-WRITE,P-VIEW-META", "", null));
    String body = createBody("재시도", "일반", "조직", "P-TEAM-WRITE,P-VIEW-META", "", approval);
    var request = flows.write("/api/v1/org/roles", body, owner);
    String first =
        flows.body(mvc.perform(request).andExpect(status().isCreated())).path("id").asString();
    String second =
        flows.body(mvc.perform(request).andExpect(status().isCreated())).path("id").asString();
    assertThat(second).isEqualTo(first);
    assertThat(
            Seeds.count(postgres, "select count(*) from mlaa.access_role where org_id is not null"))
        .isEqualTo(1);
  }

  @Test
  void 역할_쓰기_권한이_없으면_만들지_못하고_승인_화면도_열지_못한다() throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/org/roles",
                createBody(
                    "구성원이 만든 역할", "일반", "조직", "P-VIEW-META", "", UUID.randomUUID().toString()),
                member))
        .andExpect(status().isForbidden());
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"권한 역할\",\"target_version\":1,\"request_digest\":\"%s\"}"
                    .formatted("00".repeat(32)),
                member))
        .andExpect(status().isForbidden());
    assertThat(
            Seeds.count(postgres, "select count(*) from mlaa.access_role where org_id is not null"))
        .isZero();
  }

  @Test
  void 서비스_관리_행위는_소유자도_조직_프로젝트_역할에_담지_못한다() throws Exception {
    // 할 수 있음 — 조직 역할 · 프로젝트 역할 모두
    create(owner, "운영 흉내", "일반", "조직", "P-OP-SERVICE-CONTROL,P-VIEW-META", "")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/allowed_actions/0"))
        .andExpect(jsonPath("$.errors[0].message").value("서비스 관리 행위는 조직 · 프로젝트 역할에 담지 않습니다"));
    unprocessable(
        create(owner, "초대 흉내", "일반", "프로젝트", "P-OP-INVITE,P-VIEW-CONTENT", ""),
        "/allowed_actions/0");
    // 남에게 줄 수 있음 — 조직 역할은 범위 검사를 건너뛰는 자리라 따로 막는다
    create(owner, "넘김 흉내", "일반", "조직", "P-VIEW-META", "P-OP-SERVICE-CONTROL")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/grantable_actions/0"))
        .andExpect(jsonPath("$.errors[0].message").value("서비스 관리 행위는 조직 · 프로젝트 역할에 담지 않습니다"));
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.role_allowed_action where org_id is not null and act_class = '서비스'"))
        .isZero();
  }

  @Test
  void 담을_수_없는_세부_권한과_잘못된_자리는_거부된다() throws Exception {
    // 일반 역할에 승인 행위
    unprocessable(
        create(owner, "가", "일반", "프로젝트", "P-BASELINE-CHANGE,P-VIEW-CONTENT", ""),
        "/allowed_actions/0");
    // 남에게 줄 수 있음에 승인 행위
    unprocessable(
        create(owner, "나", "승인 전용", "프로젝트", "P-BASELINE-CHANGE", "P-BASELINE-CHANGE"),
        "/grantable_actions/0");
    // 소유자만 하는 일
    unprocessable(
        create(owner, "다", "일반", "조직", "P-POLICY-CHANGE,P-VIEW-META", ""), "/allowed_actions/0");
    // 범위 종류에 없는 행위(계정 발급은 조직 역할에만)
    unprocessable(
        create(owner, "라", "일반", "프로젝트", "P-ACCOUNT-ISSUE,P-VIEW-META", ""), "/allowed_actions/0");
    // 따름 — 요구 쓰기에는 내용 보기가 있어야 한다
    unprocessable(create(owner, "마", "일반", "프로젝트", "P-REQ", ""), "/allowed_actions/0");
    // 할 수 있음이 비었다
    unprocessable(create(owner, "바", "일반", "조직", "", ""), "/allowed_actions");
    // 이름 겹침 — 제품 기본 역할의 이름과도
    unprocessable(create(owner, " 편집자 ", "일반", "프로젝트", "P-VIEW-CONTENT", ""), "/name");
    // 옛 납작한 칸과 함께
    mvc.perform(
            flows.write(
                "/api/v1/org/roles",
                "{\"name\":\"사\",\"action_id\":\"P-REQ\",\"role_class\":\"일반\",\"scope_kind\":\"조직\","
                    + "\"allowed_actions\":[\"P-VIEW-META\"],\"grantable_actions\":[]}",
                owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"));
    // 승인 행위가 든 승인 전용 역할은 된다
    create(owner, "검토 승인", "승인 전용", "프로젝트", "P-BASELINE-CHANGE,P-VIEW-CONTENT", "")
        .andExpect(status().isCreated());
    assertThat(
            Seeds.count(postgres, "select count(*) from mlaa.access_role where org_id is not null"))
        .isEqualTo(1);
  }

  @Test
  void 승인이_다른_내용에_묶였으면_만들지_못한다() throws Exception {
    String approval =
        flows.managementApproval(
            owner,
            "권한 역할",
            null,
            null,
            inputs(null, null, "보기만", "일반", "조직", "P-VIEW-META", "", null));
    mvc.perform(
            flows.write(
                "/api/v1/org/roles",
                createBody("보기만", "일반", "조직", "P-TEAM-WRITE,P-VIEW-META", "", approval),
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/roles",
                createBody("승인 없음", "일반", "조직", "P-VIEW-META", "", null),
                owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(
            Seeds.count(postgres, "select count(*) from mlaa.access_role where org_id is not null"))
        .isZero();
  }

  // ---------------------------------------------------------------- 담는 울타리

  @Test
  void 소유자가_아니면_내가_남에게_줄_수_있는_세부_권한만_역할에_담는다() throws Exception {
    // 역할 쓰기 · 역할 주기가 있고 남에게 줄 수 있음은 팀 관리 · 목록 보기 · 역할 쓰기 · 역할 주기뿐인 조직 역할
    String keeper =
        created(
            owner,
            "팀 관리 위임",
            "조직",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META");
    Cookie manager = flows.workSession(owner, "manager@example.test", Seeds.MEMBER_ROLE);
    give(owner, manager, keeper, null);
    // 울타리 안 — 된다
    create(manager, "팀 정리", "일반", "조직", "P-TEAM-WRITE,P-VIEW-META", "")
        .andExpect(status().isCreated());
    // 울타리 밖(계정 발급) — 422, 거부 감사
    create(manager, "발급 위임", "일반", "조직", "P-ACCOUNT-ISSUE,P-VIEW-META", "")
        .andExpect(status().isUnprocessableContent());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-ROLE-WRITE' and decision = '거부'"
                    + " and reason = '범위_밖'"))
        .isEqualTo(1);
    // 승인 역할 주기가 없으면 승인 전용 역할은 403
    create(manager, "승인 위임", "승인 전용", "프로젝트", "P-BASELINE-CHANGE", "")
        .andExpect(status().isForbidden());
    // 소유자는 막힘 없음
    create(owner, "발급 위임", "일반", "조직", "P-ACCOUNT-ISSUE,P-VIEW-META", "")
        .andExpect(status().isCreated());
  }

  // ---------------------------------------------------------------- 고치기 · 영향

  @Test
  void 받은_사람이_있으면_영향_지문이_맞아야_새_버전이_되고_다음_판정부터_권한이_준다() throws Exception {
    String id = created(owner, "요구 작성", "프로젝트", "P-REQ,P-VIEW-CONTENT", "");
    give(owner, member, id, project);
    // 바뀌는 것이 없는 사람 — 다른 할당이 없으므로 요구 쓰기를 잃는다
    JsonNode impact = preview(owner, id, 1, "P-VIEW-CONTENT", "");
    assertThat(impact.path("summary").path("grant_count").asInt()).isEqualTo(1);
    assertThat(impact.path("summary").path("losing_accounts").asInt()).isEqualTo(1);
    assertThat(impact.path("items").get(0).path("lost").toString()).isEqualTo("[\"P-REQ\"]");
    assertThat(impact.path("removed_actions").toString()).isEqualTo("[\"P-REQ\"]");
    String fingerprint = impact.path("impact_fingerprint").asString();
    // 지문 없이 · 다른 지문으로 — 409
    update(owner, id, 1, "요구 작성", "프로젝트", "P-VIEW-CONTENT", "", null)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.errors[0].field").value("/impact_fingerprint"));
    update(owner, id, 1, "요구 작성", "프로젝트", "P-VIEW-CONTENT", "", "0".repeat(64))
        .andExpect(status().isConflict());
    assertThat(version(id)).isEqualTo(1);
    // 맞는 지문 — 새 버전
    update(owner, id, 1, "요구 작성", "프로젝트", "P-VIEW-CONTENT", "", fingerprint)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(2));
    assertThat(version(id)).isEqualTo(2);
    JsonNode mine =
        flows.body(
            mvc.perform(get("/api/v1/me/permissions?project_id=" + project).cookie(member))
                .andExpect(status().isOk()));
    assertThat(mine.path("actions").toString()).doesNotContain("P-REQ").contains("P-VIEW-CONTENT");
    // 낡은 버전으로 고치면 409
    update(owner, id, 1, "요구 작성", "프로젝트", "P-REQ,P-VIEW-CONTENT", "", null)
        .andExpect(status().isConflict());
  }

  @Test
  void 제품_기본_역할은_고치지_못하고_범위_종류는_바꾸지_못한다() throws Exception {
    update(
            owner,
            Seeds.PROJECT_MEMBER_ROLE.toString(),
            1,
            "편집자",
            "프로젝트",
            "P-VIEW-CONTENT",
            "",
            null)
        .andExpect(status().isUnprocessableContent());
    String id = created(owner, "조직 보기", "조직", "P-VIEW-META", "");
    mvc.perform(
            flows.put(
                "/api/v1/org/roles/" + id,
                "{\"base_version\":1,\"scope_kind\":\"프로젝트\",\"allowed_actions\":[\"P-VIEW-META\"],"
                    + "\"grantable_actions\":[]}",
                owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/scope_kind"));
  }

  @Test
  void 이_역할로_준_할당을_더는_덮지_못하게_되면_저장하지_않는다() throws Exception {
    String basis = created(owner, "요구 위임", "조직", "P-GRANT,P-VIEW-META", "P-REQ,P-VIEW-CONTENT");
    Cookie manager = flows.workSession(owner, "manager@example.test", Seeds.MEMBER_ROLE);
    give(owner, manager, basis, null);
    String target = created(owner, "요구 쓰기만", "프로젝트", "P-REQ,P-VIEW-CONTENT", "");
    give(manager, member, target, project);
    JsonNode impact = preview(owner, basis, 1, "P-GRANT,P-VIEW-META", "P-VIEW-CONTENT");
    assertThat(impact.path("summary").path("overflow_count").asInt()).isEqualTo(1);
    assertThat(impact.path("overflow_items").get(0).path("reason").asString())
        .contains("남에게 줄 수 있음");
    update(
            owner,
            basis,
            1,
            "요구 위임",
            "조직",
            "P-GRANT,P-VIEW-META",
            "P-VIEW-CONTENT",
            impact.path("impact_fingerprint").asString())
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/grantable_actions"));
    assertThat(version(basis)).isEqualTo(1);
  }

  @Test
  void 받은_계정이_있는_역할에서_행위를_빼는_것은_내가_그_행위를_남에게_줄_수_있을_때만_한다() throws Exception {
    // 역할 쓰기 · 역할 주기가 있고 남에게 줄 수 있음은 팀 관리 · 목록 보기 · 역할 쓰기 · 역할 주기뿐인 조직 역할
    String keeper =
        created(
            owner,
            "팀 관리 위임",
            "조직",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META");
    Cookie manager = flows.workSession(owner, "manager@example.test", Seeds.MEMBER_ROLE);
    give(owner, manager, keeper, null);
    String wide = "P-ACCOUNT-ISSUE,P-TEAM-WRITE,P-VIEW-META";
    String narrow = "P-TEAM-WRITE,P-VIEW-META";

    // 받은 계정이 없으면 지금처럼 — 내가 줄 수 없는 행위(계정 발급)도 뺀다
    String unused = created(owner, "안 쓰는 역할", "조직", wide, "");
    update(manager, unused, 1, "안 쓰는 역할", "조직", narrow, "", null).andExpect(status().isOk());

    // 남의 계정이 받은 역할 — 계정 발급을 빼면 그 계정의 권한이 준다. 내가 줄 수 없는 행위라 거부하고 감사에 남긴다
    String held = created(owner, "발급과 팀", "조직", wide, "");
    give(owner, member, held, null);
    String fingerprint =
        preview(manager, held, 1, narrow, "").path("impact_fingerprint").asString();
    update(manager, held, 1, "발급과 팀", "조직", narrow, "", fingerprint)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("계정 발급")));
    assertThat(version(held)).isEqualTo(1);
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-ROLE-WRITE' and decision = '거부'"
                    + " and reason = '범위_밖' and target_id = '"
                    + held
                    + "'"))
        .isEqualTo(1);
    JsonNode mine =
        flows.body(
            mvc.perform(get("/api/v1/me/permissions").cookie(member)).andExpect(status().isOk()));
    assertThat(mine.path("actions").toString()).contains("P-ACCOUNT-ISSUE");

    // 남에게 줄 수 있음에서 빼는 것도 같다
    String giver =
        created(owner, "발급 위임", "조직", "P-GRANT,P-VIEW-META", "P-ACCOUNT-ISSUE,P-VIEW-META");
    give(owner, member, giver, null);
    fingerprint =
        preview(manager, giver, 1, "P-GRANT,P-VIEW-META", "P-VIEW-META")
            .path("impact_fingerprint")
            .asString();
    update(manager, giver, 1, "발급 위임", "조직", "P-GRANT,P-VIEW-META", "P-VIEW-META", fingerprint)
        .andExpect(status().isForbidden());
    assertThat(version(giver)).isEqualTo(1);

    // 내가 줄 수 있는 행위(팀 관리)는 뺀다
    String team = created(owner, "팀과 목록", "조직", narrow, "");
    give(owner, member, team, null);
    fingerprint =
        preview(manager, team, 1, "P-VIEW-META", "").path("impact_fingerprint").asString();
    update(manager, team, 1, "팀과 목록", "조직", "P-VIEW-META", "", fingerprint)
        .andExpect(status().isOk());

    // 받은 할당이 모두 자기 계정의 것이면 스스로 내려놓는 것이라 상한 밖이다
    String own = created(owner, "내가 받은 역할", "조직", wide, "");
    give(owner, manager, own, null);
    fingerprint = preview(manager, own, 1, narrow, "").path("impact_fingerprint").asString();
    update(manager, own, 1, "내가 받은 역할", "조직", narrow, "", fingerprint).andExpect(status().isOk());

    // 소유자 계정은 막힘 없음
    fingerprint = preview(owner, held, 1, narrow, "").path("impact_fingerprint").asString();
    update(owner, held, 1, "발급과 팀", "조직", narrow, "", fingerprint).andExpect(status().isOk());
    assertThat(version(held)).isEqualTo(2);
  }

  @Test
  void 자기가_받은_역할을_넓히면_거부하지_않고_버전과_감사에_표지를_남긴다() throws Exception {
    String keeper =
        created(
            owner,
            "팀 관리 위임",
            "조직",
            "P-GRANT,P-ROLE-WRITE,P-VIEW-META",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META");
    Cookie manager = flows.workSession(owner, "manager@example.test", Seeds.MEMBER_ROLE);
    give(owner, manager, keeper, null);
    JsonNode impact =
        preview(
            manager,
            keeper,
            1,
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META");
    assertThat(impact.path("self_widen").asString()).isEqualTo("자기 계정");
    assertThat(impact.path("added_actions").toString()).isEqualTo("[\"P-TEAM-WRITE\"]");
    update(
            manager,
            keeper,
            1,
            "팀 관리 위임",
            "조직",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
            impact.path("impact_fingerprint").asString())
        .andExpect(status().isOk());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.access_role_version where role_id = '"
                    + keeper
                    + "' and ver = 2 and self_widen = '자기 계정'"))
        .isEqualTo(1);
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-ROLE-WRITE' and decision = '허용'"
                    + " and basis like '%자기 권한 넓힘=자기 계정%'"))
        .isEqualTo(1);
    // 울타리 밖으로는 자기 역할도 넓히지 못한다
    update(
            manager,
            keeper,
            2,
            "팀 관리 위임",
            "조직",
            "P-ACCOUNT-ISSUE,P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
            "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
            preview(
                    owner,
                    keeper,
                    2,
                    "P-ACCOUNT-ISSUE,P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META",
                    "P-GRANT,P-ROLE-WRITE,P-TEAM-WRITE,P-VIEW-META")
                .path("impact_fingerprint")
                .asString())
        .andExpect(status().isUnprocessableContent());
    assertThat(version(keeper)).isEqualTo(2);
  }

  // ---------------------------------------------------------------- 보관 · 되살리기

  @Test
  void 받은_사람이_있으면_보관하지_못하고_회수한_뒤_보관과_되살리기를_한다() throws Exception {
    String id = created(owner, "임시 역할", "프로젝트", "P-VIEW-CONTENT", "");
    String grant = give(owner, member, id, project);
    mvc.perform(flows.write("/api/v1/org/roles/" + id + "/archive", "{\"base_version\":1}", owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/role-grants/" + grant + "/revoke",
                flows.revokeWithApproval(grant, project, owner),
                owner))
        .andExpect(status().isOk());
    mvc.perform(flows.write("/api/v1/org/roles/" + id + "/archive", "{\"base_version\":1}", member))
        .andExpect(status().isForbidden());
    mvc.perform(flows.write("/api/v1/org/roles/" + id + "/archive", "{\"base_version\":1}", owner))
        .andExpect(responseSchema("post", "/api/v1/org/roles/{role_id}/archive", 200));
    assertThat(role(owner, id, false).isMissingNode()).isTrue();
    assertThat(role(owner, id, true).path("archived_at").asString()).isNotBlank();
    // 보관한 역할은 고치지 못하고 새로 줄 수 없다
    update(owner, id, 1, "임시 역할", "프로젝트", "P-VIEW-CONTENT", "", null)
        .andExpect(status().isUnprocessableContent());
    // 같은 이름의 역할이 생기면 되살리지 못한다
    created(owner, "임시 역할", "프로젝트", "P-VIEW-CONTENT", "");
    mvc.perform(flows.write("/api/v1/org/roles/" + id + "/restore", "{\"base_version\":1}", owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/name"));
    Seeds.run(
        postgres,
        "update mlaa.access_role set archived_at = now() where org_id is not null and id <> '"
            + id
            + "'");
    mvc.perform(flows.write("/api/v1/org/roles/" + id + "/restore", "{\"base_version\":1}", owner))
        .andExpect(status().isOk());
    assertThat(role(owner, id, false).path("archived_at").isMissingNode()).isTrue();
  }

  @Test
  void 만들기_미리_보기는_받은_사람_0이고_계약_모양이다() throws Exception {
    JsonNode impact =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/roles/impact-preview",
                        "{\"role_class\":\"일반\",\"scope_kind\":\"조직\",\"allowed_actions\":[\"P-VIEW-CONTENT\",\"P-VIEW-META\"],"
                            + "\"grantable_actions\":[]}",
                        owner))
                .andExpect(responseSchema("post", "/api/v1/org/roles/impact-preview", 200)));
    assertThat(impact.path("current_version").asInt()).isZero();
    assertThat(impact.path("summary").path("grant_count").asInt()).isZero();
    assertThat(impact.path("org_wide_content").asBoolean()).isTrue();
    assertThat(impact.path("impact_fingerprint").asString()).hasSize(64);
  }
}
