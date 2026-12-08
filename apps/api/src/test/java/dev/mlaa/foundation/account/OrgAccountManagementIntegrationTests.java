package dev.mlaa.foundation.account;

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
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 구성원 고치기 · 연결 해제 · 계정 폐기 · 활성화 코드 목록/철회/다시 보내기 · 계정 목록 조건 · 계정 상세의 계산 칸. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class OrgAccountManagementIntegrationTests {

  private static final String DETAIL = "/api/v1/org/accounts/{account_id}";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  /**
   * 구성원 등록 → 계정 발급(조직 범위 역할) → 연결. 첫 접속까지 마치면 그 사람의 세션도.
   *
   * @param member 구성원 ID
   * @param account 계정 ID
   * @param code 활성화 코드 원문
   * @param codeId 활성화 코드 ID
   * @param session 첫 접속을 마쳤으면 그 세션
   */
  private record Worker(
      String member, String account, String code, String codeId, Cookie session) {}

  private String member(Cookie owner, String name, String email) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/members",
                        "{\"name\":\"" + name + "\",\"email\":\"" + email + "\"}",
                        owner))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private String issue(Cookie owner, UUID role) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/accounts",
                        "{\"role_grants\":[{\"role_id\":\"" + role + "\",\"scope_kind\":\"조직\"}]}",
                        owner))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private Worker worker(Cookie owner, String name, String email, UUID role, boolean activate)
      throws Exception {
    String member = member(owner, name, email);
    String account = issue(owner, role);
    JsonNode linked =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/accounts/" + account + "/link",
                        "{\"member_id\":\"" + member + "\",\"send_link_mail\":true}",
                        owner))
                .andExpect(status().isCreated()));
    String code = linked.path("activation_code").asString();
    Cookie session = null;
    if (activate) {
      flows.verifyEmailForActivation(code);
      session = flows.login(flows.registerPasskey(code));
    }
    return new Worker(member, account, code, linked.path("activation_code_id").asString(), session);
  }

  private String me(Cookie session) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/me").cookie(session))).path("id").asString();
  }

  private JsonNode detail(Cookie session, String account) throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/org/accounts/" + account).cookie(session))
            .andExpect(responseSchema(DETAIL)));
  }

  @Test
  void 발급하면_바탕_역할이_요청에_없어도_한_번_붙는다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "바탕 조직");
    String onlyAdmin = issue(owner, Seeds.ORG_ADMIN_ROLE);
    String withBase =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/accounts",
                            "{\"role_grants\":[{\"role_id\":\"%s\",\"scope_kind\":\"조직\"},{\"role_id\":\"%s\",\"scope_kind\":\"조직\"}]}"
                                .formatted(Seeds.MEMBER_ROLE, Seeds.ORG_ADMIN_ROLE),
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    for (String account : List.of(onlyAdmin, withBase)) {
      assertThat(
              count(
                  "select count(*) from mlaa.role_grant where subject_id = '"
                      + account
                      + "' and role_id = '"
                      + Seeds.MEMBER_ROLE
                      + "' and scope_kind = '조직'"))
          .isEqualTo(1);
      assertThat(count("select count(*) from mlaa.role_grant where subject_id = '" + account + "'"))
          .isEqualTo(2);
    }
  }

  @Test
  void 구성원_정보를_고치면_이메일_인증이_풀리고_주인_구성원의_이메일은_바꾸지_못한다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "고치기 조직");
    Worker worker = worker(owner, "김업무", "worker@example.test", Seeds.MEMBER_ROLE, true);
    assertThat(detail(owner, worker.account()).path("email_state").asString()).isEqualTo("인증됨");
    long memberVersion = count("select ver from mlaa.member where id = '" + worker.member() + "'");

    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + worker.member(),
                "{\"name\":\"김새이름\",\"email\":\"New@Example.test\",\"phone\":\"+821012345678\"}",
                owner))
        .andExpect(responseSchema("put", "/api/v1/org/members/{member_id}", 200))
        .andExpect(jsonPath("$.id").value(worker.member()));
    JsonNode changed = detail(owner, worker.account());
    assertThat(changed.path("member_name").asString()).isEqualTo("김새이름");
    assertThat(changed.path("email").asString()).isEqualTo("new@example.test");
    assertThat(changed.path("phone").asString()).isEqualTo("+821012345678");
    assertThat(changed.path("email_state").asString()).isEqualTo("미인증");
    assertThat(changed.has("email_verified_at")).isFalse();

    // 보내지 않은 휴대폰은 비운다 · 같은 이메일이면 인증 상태는 그대로
    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + worker.member(),
                "{\"name\":\"김새이름\",\"email\":\"new@example.test\"}",
                owner))
        .andExpect(status().isOk());
    assertThat(detail(owner, worker.account()).has("phone")).isFalse();
    assertThat(count("select ver from mlaa.member where id = '" + worker.member() + "'"))
        .isEqualTo(memberVersion + 2);

    // 형식 검사
    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + worker.member(),
                "{\"name\":\"김\",\"email\":\"new@example.test\",\"phone\":\"010-1234-5678\"}",
                owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.code").doesNotExist());

    // 주인 구성원의 이메일은 주인 본인이 바꾼다
    String ownerMember = detail(owner, me(owner)).path("member_id").asString();
    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + ownerMember,
                "{\"name\":\"소유자\",\"email\":\"other@example.test\"}",
                owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + ownerMember,
                "{\"name\":\"소유자 새 이름\",\"email\":\"owner@example.test\"}",
                owner))
        .andExpect(status().isOk());

    // 보기만 하는 계정은 403, 다른 조직은 404
    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + worker.member(),
                "{\"name\":\"x\",\"email\":\"x@example.test\"}",
                worker.session()))
        .andExpect(status().isForbidden());
    Cookie other = flows.ownerSession("other-owner@example.test", "다른 조직");
    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + worker.member(),
                "{\"name\":\"x\",\"email\":\"x@example.test\"}",
                other))
        .andExpect(status().isNotFound());

    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-MEMBER-WRITE'"
                    + " and decision = '허용' and target_id = '"
                    + worker.member()
                    + "'"))
        .isEqualTo(3); // 등록 · 고치기 둘
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-MEMBER-WRITE'"
                    + " and decision = '거부' and reason = '행위_권한_없음' and target_id = '"
                    + worker.member()
                    + "'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-MEMBER-WRITE'"
                    + " and decision = '거부' and reason = '볼_권한_없음'"))
        .isEqualTo(1);
  }

  @Test
  void 연결을_해제하면_패스키와_세션이_무효가_되고_계정과_역할은_남는다() throws Exception {
    Cookie owner = flows.ownerSession("owner2@example.test", "해제 조직");
    Worker worker = worker(owner, "박해제", "unlink@example.test", Seeds.MEMBER_ROLE, true);
    mvc.perform(get("/api/v1/me").cookie(worker.session())).andExpect(status().isOk());
    JsonNode before = detail(owner, worker.account());
    // 조직 구성원 바탕에는 허용 행위가 없다(프로젝트 만들기는 프로젝트 등록 권한을 켠 계정만)
    assertThat(before.path("effective_actions").size()).isZero();
    long authVersion = count("select auth_ver from mlaa.organization");

    // 보기만 하는 계정은 해제하지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + worker.account() + "/unlink", "{}", worker.session()))
        .andExpect(status().isForbidden());

    mvc.perform(flows.write("/api/v1/org/accounts/" + worker.account() + "/unlink", "{}", owner))
        .andExpect(responseSchema("post", "/api/v1/org/accounts/{account_id}/unlink", 200))
        .andExpect(jsonPath("$.id").value(worker.account()));

    mvc.perform(get("/api/v1/me").cookie(worker.session())).andExpect(status().isUnauthorized());
    assertThat(count("select count(*) from mlaa.authenticator where removed_at is null"))
        .isEqualTo(1); // 소유자의 패스키만 남는다
    assertThat(
            count(
                "select count(*) from mlaa.login_session s join mlaa.account_link l on l.id = s.link_id"
                    + " where l.acc_id = '"
                    + worker.account()
                    + "' and s.revoked_at is null"))
        .isZero();
    assertThat(count("select auth_ver from mlaa.organization")).isEqualTo(authVersion + 1);

    JsonNode after = detail(owner, worker.account());
    assertThat(after.path("linked").asBoolean()).isFalse();
    assertThat(after.path("display").asString()).isEqualTo("연결 없음 · 작업");
    assertThat(after.path("member_id").asString()).isEqualTo(worker.member());
    assertThat(after.path("unlinked_at").isString()).isTrue();
    assertThat(after.path("effective_actions").size()).isZero();
    assertThat(after.path("role_grants").get(0).path("state").asString()).isEqualTo("유효");

    // 다시 해제 · 소유자 계정 해제는 422, 없는 계정은 404
    mvc.perform(flows.write("/api/v1/org/accounts/" + worker.account() + "/unlink", "{}", owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/org/accounts/" + me(owner) + "/unlink", "{}", owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/org/accounts/" + UUID.randomUUID() + "/unlink", "{}", owner))
        .andExpect(status().isNotFound());
    Cookie other = flows.ownerSession("other2@example.test", "다른 조직 둘");
    mvc.perform(flows.write("/api/v1/org/accounts/" + worker.account() + "/unlink", "{}", other))
        .andExpect(status().isNotFound());

    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-ACCOUNT-LINK'"
                    + " and decision = '허용' and target_id = '"
                    + worker.account()
                    + "'"))
        .isEqualTo(2); // 연결 · 해제
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-ACCOUNT-LINK'"
                    + " and decision = '거부' and target_id = '"
                    + worker.account()
                    + "'"))
        .isEqualTo(3); // 권한 없음 · 다시 해제 · 다른 조직(볼 수 없음)
  }

  @Test
  void 계정을_폐기하면_지금_연결도_같은_처리에서_끊고_소유자_계정은_폐기하지_못한다() throws Exception {
    Cookie owner = flows.ownerSession("owner3@example.test", "폐기 조직");
    Worker worker = worker(owner, "최폐기", "retire@example.test", Seeds.MEMBER_ROLE, true);
    String unlinked = issue(owner, Seeds.MEMBER_ROLE);

    mvc.perform(
            flows.write(
                "/api/v1/org/accounts/" + worker.account() + "/retire", "{}", worker.session()))
        .andExpect(status().isForbidden());
    mvc.perform(flows.write("/api/v1/org/accounts/" + worker.account() + "/retire", "{}", owner))
        .andExpect(responseSchema("post", "/api/v1/org/accounts/{account_id}/retire", 200))
        .andExpect(jsonPath("$.id").value(worker.account()));
    mvc.perform(get("/api/v1/me").cookie(worker.session())).andExpect(status().isUnauthorized());
    JsonNode retired = detail(owner, worker.account());
    assertThat(retired.path("retired_at").isString()).isTrue();
    assertThat(retired.path("linked").asBoolean()).isFalse();
    assertThat(
            count(
                "select count(*) from mlaa.account_link where unlinked_at is null and acc_id = '"
                    + worker.account()
                    + "'"))
        .isZero();

    // 연결 없는 계정도 폐기된다(해제 감사 없이)
    mvc.perform(flows.write("/api/v1/org/accounts/" + unlinked + "/retire", "{}", owner))
        .andExpect(status().isOk());

    mvc.perform(flows.write("/api/v1/org/accounts/" + worker.account() + "/retire", "{}", owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/org/accounts/" + me(owner) + "/retire", "{}", owner))
        .andExpect(status().isUnprocessableContent());
    Cookie other = flows.ownerSession("other3@example.test", "다른 조직 셋");
    mvc.perform(flows.write("/api/v1/org/accounts/" + worker.account() + "/retire", "{}", other))
        .andExpect(status().isNotFound());

    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '허용'"
                    + " and action_id in ('P-ACCOUNT-ISSUE', 'P-ACCOUNT-LINK') and target_id = '"
                    + worker.account()
                    + "'"))
        .isEqualTo(4); // 발급 · 연결 · 폐기에 따른 해제 · 폐기
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '허용'"
                    + " and action_id = 'P-ACCOUNT-LINK' and target_id = '"
                    + unlinked
                    + "'"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부'"
                    + " and action_id = 'P-ACCOUNT-ISSUE' and reason = '행위_권한_없음'"))
        .isEqualTo(1);
  }

  @Test
  void 활성화_코드는_같은_권한의_관리자_누구나_보고_다시_보내고_철회한다() throws Exception {
    Cookie owner = flows.ownerSession("owner4@example.test", "코드 조직");
    Worker pending = worker(owner, "정대기", "pending@example.test", Seeds.MEMBER_ROLE, false);
    String path = "/api/v1/org/accounts/" + pending.account() + "/activation-codes";

    JsonNode first =
        flows.body(
            mvc.perform(get(path).cookie(owner))
                .andExpect(responseSchema("/api/v1/org/accounts/{account_id}/activation-codes")));
    assertThat(first.path("total").asInt()).isEqualTo(1);
    assertThat(first.path("items").get(0).path("delivery").asString()).isEqualTo("링크 메일");
    assertThat(first.path("items").get(0).has("activation_code")).isFalse();

    outbox.clear();
    JsonNode resent =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/activation-codes/" + pending.codeId() + "/resend",
                        "{\"send_link_mail\":false}",
                        owner))
                .andExpect(
                    responseSchema("post", "/api/v1/org/activation-codes/{code_id}/resend", 200)));
    assertThat(outbox.messages()).isEmpty();
    String newCode = resent.path("activation_code_id").asString();
    // 옛 코드는 무효, 새 코드만 유효
    mvc.perform(
            flows.write(
                "/api/v1/auth/activation/check",
                "{\"activation_code\":\"" + pending.code() + "\"}"))
        .andExpect(jsonPath("$.valid").value(false));
    mvc.perform(
            flows.write(
                "/api/v1/auth/activation/check",
                "{\"activation_code\":\"" + resent.path("activation_code").asString() + "\"}"))
        .andExpect(jsonPath("$.valid").value(true));
    JsonNode second = flows.body(mvc.perform(get(path + "?sort=-revoked_at").cookie(owner)));
    assertThat(second.path("total").asInt()).isEqualTo(2);
    assertThat(second.path("items").get(0).path("revoked_at").isString()).isTrue();
    assertThat(second.path("items").get(1).path("delivery").asString()).isEqualTo("사람 전달");
    mvc.perform(get(path + "?q=링크").cookie(owner)).andExpect(jsonPath("$.total").value(1));
    mvc.perform(get(path + "?filter=delivery:eq:x").cookie(owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    mvc.perform(get(path + "?sort=hash").cookie(owner))
        .andExpect(status().isUnprocessableContent());

    // 발급한 사람이 아니어도 같은 권한(P-ACCOUNT-LINK)을 가진 관리자는 목록에서 보고 다시 보내고 철회한다
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    mvc.perform(get(path + "?sort=-revoked_at").cookie(admin))
        .andExpect(responseSchema("/api/v1/org/accounts/{account_id}/activation-codes"))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[?(@.id == '" + newCode + "')]").isNotEmpty());
    JsonNode byAdmin =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/activation-codes/" + newCode + "/resend",
                        "{\"send_link_mail\":false}",
                        admin))
                .andExpect(status().isOk()));
    String adminCode = byAdmin.path("activation_code_id").asString();
    // 관리자가 낸 코드도 소유자의 목록에 보인다
    mvc.perform(get(path).cookie(owner))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items[?(@.id == '" + adminCode + "')]").isNotEmpty());
    mvc.perform(
            flows.write(
                "/api/v1/auth/activation/check",
                "{\"activation_code\":\"" + resent.path("activation_code").asString() + "\"}"))
        .andExpect(jsonPath("$.valid").value(false));
    assertThat(
            count("select count(*) from mlaa.audit_log where decision = '거부' and reason = '범위_밖'"))
        .isZero();

    // 관리자가 다시 보낸 코드를 발급하지 않은 소유자가 철회한다
    mvc.perform(flows.write("/api/v1/org/activation-codes/" + adminCode + "/revoke", "{}", owner))
        .andExpect(responseSchema("post", "/api/v1/org/activation-codes/{code_id}/revoke", 200))
        .andExpect(jsonPath("$.id").value(adminCode));
    mvc.perform(flows.write("/api/v1/org/activation-codes/" + adminCode + "/revoke", "{}", admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/activation-codes/" + UUID.randomUUID() + "/revoke", "{}", owner))
        .andExpect(status().isNotFound());

    // 패스키를 이미 등록한 연결에는 다시 보내지 못한다
    Worker done = worker(owner, "한완료", "done@example.test", Seeds.MEMBER_ROLE, true);
    mvc.perform(
            flows.write("/api/v1/org/activation-codes/" + done.codeId() + "/resend", "{}", owner))
        .andExpect(status().isUnprocessableContent());

    // 보기만 하는 계정은 목록 403, 다른 조직은 404
    mvc.perform(get(path).cookie(done.session())).andExpect(status().isForbidden());
    Cookie other = flows.ownerSession("other4@example.test", "다른 조직 넷");
    mvc.perform(get(path).cookie(other)).andExpect(status().isNotFound());
    mvc.perform(
            flows.write(
                "/api/v1/org/activation-codes/" + pending.codeId() + "/resend", "{}", other))
        .andExpect(status().isNotFound());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '허용'"
                    + " and action_id = 'P-ACCOUNT-LINK' and target_id = '"
                    + adminCode
                    + "'"))
        .isEqualTo(2); // 관리자가 다시 보내기로 만든 코드 · 소유자의 철회
    // 연결 발급 권한이 없으면 철회하지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/org/activation-codes/" + done.codeId() + "/revoke", "{}", done.session()))
        .andExpect(status().isForbidden());
  }

  @Test
  void 계정_목록은_찾기와_정렬을_서버에서_처리하고_상세는_팀_소속과_유효_권한을_채운다() throws Exception {
    Cookie owner = flows.ownerSession("owner5@example.test", "목록 조직");
    // 조직 구성원에는 허용 행위가 없어 유효 권한을 보려고 행위 하나짜리 조직 역할로 발급한다
    Worker kim = worker(owner, "김가람", "kim@example.test", Seeds.projectMakerRole(postgres), false);
    worker(owner, "이나래", "lee@example.test", Seeds.ORG_ADMIN_ROLE, false);
    issue(owner, Seeds.MEMBER_ROLE);

    mvc.perform(get("/api/v1/org/accounts").cookie(owner))
        .andExpect(responseSchema("/api/v1/org/accounts"))
        .andExpect(jsonPath("$.total").value(4));
    mvc.perform(get("/api/v1/org/accounts?q=가람").cookie(owner))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(kim.account()));
    mvc.perform(get("/api/v1/org/accounts?q=조직 관리자").cookie(owner))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].member_name").value("이나래"));
    mvc.perform(get("/api/v1/org/accounts?q=연결 없음").cookie(owner))
        .andExpect(jsonPath("$.total").value(1));
    mvc.perform(get("/api/v1/org/accounts?sort=-member_name&size=25").cookie(owner))
        .andExpect(jsonPath("$.size").value(25))
        .andExpect(jsonPath("$.items[0].member_name").value("이나래"))
        .andExpect(jsonPath("$.items[1].member_name").value("소유자"))
        .andExpect(jsonPath("$.items[2].member_name").value("김가람"));
    mvc.perform(get("/api/v1/org/accounts?sort=kind,-display&page=2&size=25").cookie(owner))
        .andExpect(jsonPath("$.total").value(4))
        .andExpect(jsonPath("$.page").value(2))
        .andExpect(jsonPath("$.items.length()").value(0));
    mvc.perform(get("/api/v1/org/accounts?filter=kind:eq:작업").cookie(owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/org/accounts?group=kind").cookie(owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/org/accounts?sort=email").cookie(owner))
        .andExpect(status().isUnprocessableContent());

    String team =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/org/teams", "{\"name\":\"설계팀\"}", owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.write(
                "/api/v1/org/teams/" + team + "/memberships",
                "{\"member_id\":\"" + kim.member() + "\"}",
                owner))
        .andExpect(status().isCreated());

    JsonNode detail = detail(owner, kim.account());
    assertThat(detail.path("team_memberships").size()).isEqualTo(1);
    assertThat(detail.path("team_memberships").get(0).path("team_name").asString())
        .isEqualTo("설계팀");
    assertThat(detail.path("team_memberships").get(0).has("left_at")).isFalse();
    JsonNode grant = detail.path("role_grants").get(0);
    assertThat(grant.path("same_person").asBoolean()).isFalse();
    assertThat(grant.path("basis_grant_id").isString()).isTrue();
    assertThat(detail.path("effective_actions").size()).isEqualTo(1);
    assertThat(detail.path("effective_actions").get(0).path("action_id").asString())
        .isEqualTo("P-PROJECT-CREATE");
    assertThat(detail.path("effective_actions").get(0).path("scope_kind").asString())
        .isEqualTo("조직");
    assertThat(detail.path("issuer_id").asString()).isEqualTo(me(owner));
    assertThat(detail.has("issued_at")).isFalse();
  }

  private static final UUID LINKER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000c9");

  /** 시험 전용 역할 — 할 수 있음 · 남에게 줄 수 있음을 조직 범위로 */
  private void role(UUID id, String name, String allowed, String grantable) throws Exception {
    Seeds.run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%1$s', null, '일반', 1);
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%1$s', 1, null, '%2$s', now(), '없음');
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        select '%1$s', 1, a, null, '조직', '일반', '일반' from unnest(string_to_array('%3$s', ',')) as a;
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
        select '%1$s', 1, a, null, '조직' from unnest(string_to_array('%4$s', ',')) as a;
        """
            .formatted(id, name, allowed, grantable));
  }

  private ResultActions link(Cookie session, String account, String member) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/org/accounts/" + account + "/link",
            "{\"member_id\":\""
                + member
                + "\",\"confirmed_out_of_band\":true,\"send_link_mail\":true}",
            session));
  }

  @Test
  void 계정의_감사는_그_계정이_한_일과_그_계정의_할당_구성원_연결에_한_일을_함께_보인다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "감사 조직");
    Worker one = worker(owner, "김하나", "one@example.test", Seeds.MEMBER_ROLE, true);
    Worker two = worker(owner, "김둘", "two@example.test", Seeds.MEMBER_ROLE, false);
    mvc.perform(
            flows.put(
                "/api/v1/org/members/" + one.member(),
                "{\"name\":\"김하나둘\",\"email\":\"one@example.test\"}",
                owner))
        .andExpect(status().isOk());
    // 그 계정이 한 일 — 권한 없는 시도도 그 계정을 주체로 남는다
    mvc.perform(flows.write("/api/v1/org/teams", "{\"name\":\"몰래 팀\"}", one.session()))
        .andExpect(status().isForbidden());
    JsonNode related =
        flows.body(
            mvc.perform(
                    get("/api/v1/audit-logs")
                        .param("related_account_id", one.account())
                        .param("size", "100")
                        .cookie(owner))
                .andExpect(status().isOk())
                .andExpect(responseSchema("/api/v1/audit-logs")));
    Set<String> targets = new HashSet<>();
    Set<String> actors = new HashSet<>();
    related
        .path("items")
        .forEach(row -> {
          targets.add(row.path("target_id").asString(""));
          actors.add(row.path("acc_id").asString(""));
        });
    // 발급 · 연결(대상 = 계정), 역할 주기(대상 = 할당), 구성원 등록 · 고침(대상 = 구성원), 그 계정이 한 일(주체)
    assertThat(targets).contains(one.account(), one.member());
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where subject_id = '"
                    + one.account()
                    + "' and id::text in ('"
                    + String.join("','", targets)
                    + "')"))
        .isEqualTo(1);
    assertThat(targets).doesNotContain(two.account(), two.member());
    assertThat(actors).contains(one.account());
    int onlyTarget =
        flows
            .body(
                mvc.perform(
                    get("/api/v1/audit-logs")
                        .param("target_id", one.account())
                        .param("size", "100")
                        .cookie(owner)))
            .path("total")
            .asInt();
    assertThat(related.path("total").asInt()).isGreaterThan(onlyTarget);
    // 조직 밖 계정이면 빈 목록
    mvc.perform(
            get("/api/v1/audit-logs")
                .param("related_account_id", UUID.randomUUID().toString())
                .cookie(owner))
        .andExpect(jsonPath("$.total").value(0));

    // 조직 범위 감사 보기가 없으면 403
    mvc.perform(
            get("/api/v1/audit-logs")
                .param("related_account_id", one.account())
                .cookie(one.session()))
        .andExpect(status().isForbidden());
  }

  @Test
  void 구성원_목록은_이어진_계정이_없는_사람을_먼저_보이고_조직_보기가_없으면_403이다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "구성원 조직");
    Worker one = worker(owner, "가나다", "one@example.test", Seeds.MEMBER_ROLE, true);
    String alone = member(owner, "홀로", "alone@example.test");

    mvc.perform(get("/api/v1/org/members").cookie(owner))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/org/members"))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items[0].id").value(alone))
        .andExpect(jsonPath("$.items[0].linked").value(false))
        .andExpect(jsonPath("$.items[0].account_id").doesNotExist())
        .andExpect(jsonPath("$.items[?(@.id == '" + one.member() + "')].linked").value(true))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + one.member() + "')].account_id").value(one.account()))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + one.member() + "')].email").value("one@example.test"));
    mvc.perform(get("/api/v1/org/members").param("q", "홀로").cookie(owner))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].name").value("홀로"));
    mvc.perform(get("/api/v1/org/members").param("size", "7").cookie(owner))
        .andExpect(status().isUnprocessableContent());

    mvc.perform(get("/api/v1/org/members").cookie(one.session())).andExpect(status().isForbidden());
  }

  @Test
  void 다시_연결은_대상_계정의_할당이_연결하는_사람의_줄_수_있는_범위_안일_때만_된다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "연결 조직");
    role(LINKER_ROLE, "연결 담당", "P-VIEW-META,P-ACCOUNT-LINK,P-GRANT", "P-VIEW-META");
    Cookie linker = flows.workSession(owner, "linker@example.test", LINKER_ROLE);
    String plain = issue(owner, Seeds.MEMBER_ROLE);
    String strong = issue(owner, Seeds.ORG_ADMIN_ROLE);
    String first = member(owner, "첫째", "first@example.test");
    String second = member(owner, "둘째", "second@example.test");

    // 조직 관리자 역할을 가진 계정에는 잇지 못한다 — 연결 · 코드가 생기지 않고 거부가 감사에 남는다
    link(linker, strong, first)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    assertThat(count("select count(*) from mlaa.account_link where acc_id = '" + strong + "'"))
        .isZero();
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-ACCOUNT-LINK'"
                    + " and decision = '거부' and target_id = '"
                    + strong
                    + "'"))
        .isEqualTo(1);

    // 줄 수 있는 범위 안의 계정에는 잇는다 · 소유자는 막힘 없음
    link(linker, plain, second).andExpect(status().isCreated());
    link(owner, strong, first).andExpect(status().isCreated());
  }
}
