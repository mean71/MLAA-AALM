package dev.mlaa.foundation.approval;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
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
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 결재 요청 — 쓰기 권한자가 올리고, 그 프로젝트에서 기록을 승인할 수 있는 사람 모두의 결재할 일에 보이며, 그 버전이 승인되면(어느 길이든) 닫히고 새 버전이 되면 낡아
 * 할 일에서 빠진다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RecordApprovalRequestIntegrationTests {

  private static final UUID WRITER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000c2");
  private static final UUID APPROVER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000c3");
  private static final String TODO = "/api/v1/projects/{project_id}/approval-requests";
  private static final String CREATE = "/api/v1/records/{record_id}/approval-requests";
  private static final UUID CONTENT_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000c4");

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private ClientPlatform adminDevice;
  private Cookie admin2;
  private Cookie writer;
  private Cookie owner;
  private String project;
  private String area;
  private String record;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    // 요구를 쓸 수 있지만 승인하지 못하는 역할 · 조직 전체에서 기록을 승인하는 역할
    // 승인 행위는 승인 전용 역할에만 넣을 수 있다
    role(WRITER_ROLE, "요구 작성자", "일반", "P-VIEW-META,P-VIEW-CONTENT,P-REQ");
    role(APPROVER_ROLE, "승인권자", "승인 전용", "P-VIEW-META,P-VIEW-CONTENT,P-REQ,P-BASELINE-CHANGE");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
    // 승인 전용 역할은 발급에 붙이지 않는다(패스키 다시 확인이 필요한 할당) — 시험은 할당 줄을 바로 넣는다
    admin2 = flows.workSession(owner, "admin2@example.test", Seeds.MEMBER_ROLE);
    String admin2Id =
        flows.body(mvc.perform(get("/api/v1/me").cookie(admin2))).path("id").asString();
    Seeds.run(
        postgres,
        """
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id,
          basis_kind, at, same_person, role_class, subject_kind)
        select gen_random_uuid(), a.id, '%1$s', 1, '조직', null, a.org_id,
          '명시 할당', now(), false, '승인 전용', '작업' from mlaa.account a where a.id = '%2$s';
        update mlaa.organization set auth_ver = auth_ver + 1
        where id = (select org_id from mlaa.account where id = '%2$s');
        """
            .formatted(APPROVER_ROLE, admin2Id));
    writer = flows.workSession(owner, "writer@example.test", WRITER_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"결재 시험\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
    record = requirement("첫 요구");
  }

  private void role(UUID id, String name, String roleClass, String actions) throws Exception {
    Seeds.run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%1$s', null, '%4$s', 1);
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%1$s', 1, null, '%2$s', now(), '없음');
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        select '%1$s', 1, a, null, '조직', '%4$s', case when a = 'P-BASELINE-CHANGE' then '승인' else '일반' end
        from unnest(string_to_array('%3$s', ',')) as a;
        """
            .formatted(id, name, actions, roleClass));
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
                        writer))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private ResultActions request(String target, int version, Cookie who) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/records/" + target + "/approval-requests",
            "{\"target_version\":" + version + "}",
            who));
  }

  private ResultActions todo(Cookie who) throws Exception {
    return mvc.perform(get("/api/v1/projects/" + project + "/approval-requests").cookie(who));
  }

  private JsonNode challenge(String body) throws Exception {
    return flows.body(
        mvc.perform(flows.write("/api/v1/approval-challenges", body, admin))
            .andExpect(status().isCreated()));
  }

  private ResultActions approve(JsonNode challenge) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/approvals",
            "{\"challenge_id\":\"%s\",\"credential\":%s}"
                .formatted(
                    challenge.path("id").asString(),
                    flows.assertion(adminDevice, challenge.path("public_key"))),
            admin));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  @Test
  void 쓰기_권한자가_올리면_승인권자_모두에게_보이고_승인하지_못하는_사람에게는_안_보인다() throws Exception {
    JsonNode created =
        flows.body(
            request(record, 1, writer)
                .andExpect(status().isCreated())
                .andExpect(responseSchema("post", CREATE, 201))
                .andExpect(jsonPath("$.status").value("열림"))
                .andExpect(jsonPath("$.target_id").value(record))
                .andExpect(jsonPath("$.target_version").value(1))
                .andExpect(jsonPath("$.target_kind").value("요구"))
                .andExpect(jsonPath("$.target_title").value("첫 요구"))
                .andExpect(jsonPath("$.project_id").value(project))
                .andExpect(jsonPath("$.closed_by_approval_id").doesNotExist()));
    String id = created.path("id").asString();

    for (Cookie approver : new Cookie[] {admin, admin2}) {
      todo(approver)
          .andExpect(status().isOk())
          .andExpect(responseSchema("get", TODO, 200))
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.items[0].id").value(id))
          .andExpect(jsonPath("$.items[0].status").value("열림"));
    }
    // 승인 행위가 없으면 목록과 건수 모두 빔
    todo(writer).andExpect(jsonPath("$.total").value(0)).andExpect(jsonPath("$.items").isEmpty());

    // 요청 계정 · 허용 감사(대상 = 기록, 버전 = 요청 버전)
    assertThat(
            count(
                "select count(*) from mlaa.record_approval_request q join mlaa.account_link l"
                    + " on l.acc_id = q.requester_id join mlaa.member m on m.id = l.mem_id"
                    + " where m.email = 'writer@example.test'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-REQ' and decision = '허용'"
                    + " and from_ver = 1 and target_id = '"
                    + record
                    + "'"))
        .isGreaterThanOrEqualTo(1);
  }

  @Test
  void 지금_버전이_아니면_409이고_승인된_버전이면_422이다() throws Exception {
    request(record, 2, writer)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/version_conflict"));
    request(UUID.randomUUID().toString(), 1, writer).andExpect(status().isNotFound());

    approve(
            challenge(
                "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":1}"
                    .formatted(record)))
        .andExpect(status().isCreated());
    request(record, 1, writer)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    assertThat(count("select count(*) from mlaa.record_approval_request")).isZero();
  }

  @Test
  void 요청에서_연_승인이_그_버전을_승인하면_같은_버전의_요청이_모두_닫힌다() throws Exception {
    String first = flows.body(request(record, 1, writer)).path("id").asString();
    request(record, 1, admin2).andExpect(status().isCreated());
    todo(admin).andExpect(jsonPath("$.total").value(2));

    // 대상 · 버전은 요청 줄에서 읽는다
    JsonNode opened =
        challenge("{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\"}".formatted(first));
    assertThat(
            count(
                "select count(*) from mlaa.approval_challenge where request_id = '"
                    + first
                    + "' and target_id = '"
                    + record
                    + "' and target_ver = 1"))
        .isEqualTo(1);
    approve(opened).andExpect(status().isCreated());

    todo(admin).andExpect(jsonPath("$.total").value(0));
    todo(admin2).andExpect(jsonPath("$.total").value(0));
    // 요청 줄은 남고 닫힘은 저장하지 않는다
    assertThat(count("select count(*) from mlaa.record_approval_request")).isEqualTo(2);

    // 닫힌 요청으로는 승인 화면을 열지 못한다
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\"}".formatted(first),
                admin))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 대상이_새_버전이_되면_낡아_할_일에서_빠지고_그_요청으로_승인하지_못한다() throws Exception {
    String id = flows.body(request(record, 1, writer)).path("id").asString();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                """
                {"base_version":1,"title":"고친 요구","field_values":{"req.driver":false,"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(area),
                writer))
        .andExpect(status().isOk());

    todo(admin).andExpect(jsonPath("$.total").value(0));
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\"}".formatted(id),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));

    // 새 버전으로 다시 올리면 다시 보인다 — 바로 승인해도 닫힌다
    request(record, 2, writer).andExpect(status().isCreated());
    todo(admin2).andExpect(jsonPath("$.total").value(1));
    approve(
            challenge(
                "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":2}"
                    .formatted(record)))
        .andExpect(status().isCreated());
    todo(admin2).andExpect(jsonPath("$.total").value(0));
  }

  @Test
  void 같은_사람이_같은_버전에_다시_올리면_422이고_같은_요청_ID면_처음_결과다() throws Exception {
    String key = UUID.randomUUID().toString();
    String first =
        flows
            .body(
                mvc.perform(
                        post(CREATE.replace("{record_id}", record))
                            .with(csrf())
                            .header("Idempotency-Key", key)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"target_version\":1}")
                            .cookie(writer))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 끊긴 뒤 같은 요청 ID로 다시 보내면 처음 결과 — 새 줄이 생기지 않는다
    mvc.perform(
            post(CREATE.replace("{record_id}", record))
                .with(csrf())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"target_version\":1}")
                .cookie(writer))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(first));
    // 새 요청 ID로 같은 버전을 다시 올리면 거부 — 다른 사람은 올릴 수 있다
    request(record, 1, writer)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.errors[0].field").value("/target_version"));
    request(record, 1, admin2).andExpect(status().isCreated());
    assertThat(
            count(
                "select count(*) from mlaa.record_approval_request where target_id = '"
                    + record
                    + "'"))
        .isEqualTo(2);
  }

  @Test
  void 볼_수_없는_프로젝트는_404이다() throws Exception {
    mvc.perform(get("/api/v1/projects/" + UUID.randomUUID() + "/approval-requests").cookie(admin))
        .andExpect(status().isNotFound());
  }

  private ResultActions onRecord(String target, Cookie who) throws Exception {
    return mvc.perform(get("/api/v1/records/" + target + "/approval-requests").cookie(who));
  }

  @Test
  void 올린_사람과_기록을_볼_수_있는_사람은_승인_권한_없이도_그_기록의_열린_요청을_읽는다() throws Exception {
    String id = flows.body(request(record, 1, writer)).path("id").asString();
    String writerId =
        flows.body(mvc.perform(get("/api/v1/me").cookie(writer))).path("id").asString();

    // 올린 사람(승인 권한 없음)이 새로 고쳐도 자기 요청을 본다 — 결재할 일은 비어 있다
    todo(writer).andExpect(jsonPath("$.total").value(0));
    onRecord(record, writer)
        .andExpect(status().isOk())
        .andExpect(responseSchema("get", CREATE, 200))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(id))
        .andExpect(jsonPath("$.items[0].requester_id").value(writerId))
        .andExpect(jsonPath("$.items[0].target_version").value(1))
        .andExpect(jsonPath("$.items[0].status").value("열림"))
        .andExpect(jsonPath("$.items[0].at").isString());
    onRecord(record, admin2).andExpect(jsonPath("$.total").value(1));
    // 다른 기록에는 걸리지 않는다
    onRecord(requirement("둘째 요구"), writer).andExpect(jsonPath("$.total").value(0));

    // 프로젝트를 볼 수 없는 사람에게는 없는 기록 · 없는 기록은 404
    Cookie outsider =
        flows.workSession(
            flows.ownerSession("owner2@example.test", "다른 조직"),
            "outsider@example.test",
            Seeds.ORG_ADMIN_ROLE);
    onRecord(record, outsider).andExpect(status().isNotFound());
    onRecord(UUID.randomUUID().toString(), writer).andExpect(status().isNotFound());

    // 새 버전이 되면 그 요청은 낡아 빠진다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                """
                {"base_version":1,"title":"고친 요구","field_values":{"req.driver":false,"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(area),
                writer))
        .andExpect(status().isOk());
    onRecord(record, writer).andExpect(jsonPath("$.total").value(0));
  }

  @Test
  void 승인_기록은_승인_권한자와_감사_보기_권한자가_보고_내용만_볼_수_있는_사람은_403이다() throws Exception {
    request(record, 1, writer).andExpect(status().isCreated());
    approve(
            challenge(
                "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":1}"
                    .formatted(record)))
        .andExpect(status().isCreated());
    String adminId = flows.body(mvc.perform(get("/api/v1/me").cookie(admin))).path("id").asString();

    // 승인 권한자 · 감사 보기만 가진 작성자 — 승인 ID · 승인한 때 · 승인한 계정
    for (Cookie who : new Cookie[] {admin, writer}) {
      mvc.perform(get("/api/v1/approvals").param("target_id", record).cookie(who))
          .andExpect(status().isOk())
          .andExpect(responseSchema("/api/v1/approvals"))
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.items[0].id").isString())
          .andExpect(jsonPath("$.items[0].approved_at").isString())
          .andExpect(jsonPath("$.items[0].acc_id").value(adminId));
    }
    // 내용은 보지만 승인 · 감사 보기가 없으면 403
    role(CONTENT_ROLE, "내용 읽기", "일반", "P-VIEW-CONTENT");
    Cookie reader = flows.workSession(owner, "reader@example.test", CONTENT_ROLE);
    mvc.perform(get("/api/v1/records/" + record).cookie(reader)).andExpect(status().isOk());
    mvc.perform(get("/api/v1/approvals").param("target_id", record).cookie(reader))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
  }

  @Test
  void 볼_수_없는_프로젝트의_결재_요청은_없는_요청과_같게_답한다() throws Exception {
    String id = flows.body(request(record, 1, writer)).path("id").asString();
    // 그 프로젝트를 볼 수 없는 계정(조직 구성원 역할뿐)
    Cookie outsider = flows.workSession(owner, "outsider@example.test", Seeds.MEMBER_ROLE);
    java.util.List<String> bodies =
        java.util.List.of(
            "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\"}".formatted(id),
            "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\",\"target_id\":\"%s\",\"target_version\":1}"
                .formatted(id, record),
            "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\",\"target_id\":\"%s\",\"target_version\":9}"
                .formatted(id, record),
            "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\",\"target_id\":\"%s\",\"target_version\":1}"
                .formatted(id, UUID.randomUUID()),
            "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\"}".formatted(UUID.randomUUID()));
    java.util.Set<String> replies = new java.util.LinkedHashSet<>();
    for (String body : bodies) {
      var reply =
          mvc.perform(flows.write("/api/v1/approval-challenges", body, outsider))
              .andReturn()
              .getResponse();
      replies.add(
          reply.getStatus()
              + " "
              + flows
                  .body(mvc.perform(flows.write("/api/v1/approval-challenges", body, outsider)))
                  .path("detail")
                  .asString(""));
    }
    assertThat(replies).hasSize(1);
    assertThat(replies.iterator().next()).startsWith("422 ");

    // 볼 수 있는 승인자에게는 지금처럼 대상 · 버전이 다른 것을 가려 알려 준다
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"요구\",\"approval_request_id\":\"%s\",\"target_id\":\"%s\",\"target_version\":9}"
                    .formatted(id, record),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].message").value("결재 요청의 대상 · 버전과 다릅니다"));
  }
}
