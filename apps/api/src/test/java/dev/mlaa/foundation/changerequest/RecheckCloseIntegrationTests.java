package dev.mlaa.foundation.changerequest;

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
 * 재확인 닫기 — 사람이 해결 유형 하나로 닫고 닫은 계정 · 때가 남는다. 갱신함 · 영향 없음이면 그 재확인을 낳은 링크를 원인의 지금 버전으로 옮긴다. 권한 없음 · 이미
 * 닫힘 · 낡은 갱신 버전은 거부하고 거부 감사를 남긴다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RecheckCloseIntegrationTests {

  private static final String CLOSE = "/api/v1/recheck-targets/close";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private static final tools.jackson.databind.json.JsonMapper JSON =
      tools.jackson.databind.json.JsonMapper.builder().build();

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private ClientPlatform adminDevice;
  private String project;
  private String area;

  /** 원인 기록 — 버전 2가 승인본이 된다 */
  private String cause;

  /** 영향받은 기록 — 원인의 버전 1을 가리킨다 */
  private String affected;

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
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"재확인 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
    cause = requirement("원인 요구");
    affected = requirement("영향받는 요구");
    link(affected, cause);
    edit(cause, "원인 요구 고침");
    approve(cause);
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

  private void link(String from, String to) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":%d,\"kind\":\"관련\",\"reason\":\"함께 본다\"}"
                    .formatted(from, to, latest(to)),
                admin))
        .andExpect(status().isCreated());
  }

  private void edit(String record, String title) throws Exception {
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record,
                "{\"base_version\":%d,\"title\":\"%s\"}".formatted(latest(record), title),
                admin))
        .andExpect(status().isOk());
  }

  /** 기록의 지금 판을 패스키 다시 확인으로 직접 승인한다 */
  private void approve(String record) throws Exception {
    var response =
        mvc.perform(
                flows.write(
                    "/api/v1/approval-challenges",
                    "{\"target_kind\":\"요구\",\"target_id\":\"%s\",\"target_version\":%d}"
                        .formatted(record, latest(record)),
                    admin))
            .andReturn()
            .getResponse();
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
    JsonNode opened = JSON.readTree(response.getContentAsString());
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

  /** 영향받은 기록의 열린 재확인 대상 ID — 목록 줄이 계약대로 ID를 준다 */
  private String openRecheck() throws Exception {
    JsonNode page =
        flows.body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/recheck-targets")
                        .param("target_id", affected)
                        .cookie(admin))
                .andExpect(responseSchema("/api/v1/projects/{project_id}/recheck-targets")));
    assertThat(page.path("total").asInt()).isEqualTo(1);
    JsonNode item = page.path("items").get(0);
    assertThat(item.path("cause_rec_id").asString()).isEqualTo(cause);
    assertThat(item.path("cause_ver").asInt()).isEqualTo(2);
    return item.path("id").asString();
  }

  private ResultActions close(Cookie session, String key, String body) throws Exception {
    return mvc.perform(
        post(CLOSE)
            .with(csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body)
            .cookie(session));
  }

  private ResultActions close(Cookie session, String body) throws Exception {
    return close(session, UUID.randomUUID().toString(), body);
  }

  private long audits(String decision) throws Exception {
    return count(
        "select count(*) from mlaa.audit_log where action_id = 'P-IMPACT-CLOSE' and decision "
            + decision
            + " and target_id = '"
            + affected
            + "'");
  }

  private long liveLinks(int toVersion) throws Exception {
    return count(
        ("select count(*) from mlaa.trace_link where from_id = '%s' and to_id = '%s' and kind = '관련'"
                + " and ended_at is null and to_ver = %d")
            .formatted(affected, cause, toVersion));
  }

  // ---------------------------------------------------------------- 시험

  @Test
  void 갱신함으로_닫으면_닫은_사람_때가_남고_링크가_지금_버전으로_옮겨지며_감사가_한_줄이다() throws Exception {
    String id = openRecheck();
    assertThat(liveLinks(1)).isEqualTo(1);
    edit(affected, "영향받는 요구 고침");
    String key = UUID.randomUUID().toString();
    String body = "{\"id\":\"%s\",\"close\":\"갱신함\",\"fix_ver\":2}".formatted(id);

    close(admin, key, body)
        .andExpect(responseSchema("post", CLOSE, 200))
        .andExpect(jsonPath("$.id").value(id));

    assertThat(
            count(
                "select count(*) from mlaa.recheck_target where id = '"
                    + id
                    + "' and close = '갱신함' and fix_ver = 2 and by_id is not null and at is not null"))
        .isEqualTo(1);
    // 낡은 버전을 가리키던 링크는 끊긴 채 남고, 같은 출발 · 상대 · 종류로 원인의 지금 버전을 가리키는 새 줄이 생긴다
    assertThat(liveLinks(1)).isZero();
    assertThat(liveLinks(2)).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where from_id = '%s' and to_id = '%s' and ended_at is not null"
                    .formatted(affected, cause)))
        .isEqualTo(1);
    assertThat(audits("= '허용'")).isEqualTo(1);

    // 기본 목록(열린 것)에서 빠지고, 해결 유형으로 고르면 닫은 사람과 함께 보인다
    mvc.perform(
            get("/api/v1/projects/" + project + "/recheck-targets")
                .param("target_id", affected)
                .cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(
            get("/api/v1/projects/" + project + "/recheck-targets")
                .param("target_id", affected)
                .param("close", "갱신함")
                .cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/recheck-targets"))
        .andExpect(jsonPath("$.items[0].id").value(id))
        .andExpect(jsonPath("$.items[0].close").value("갱신함"))
        .andExpect(jsonPath("$.items[0].by_id").isNotEmpty());

    // 같은 요청 ID로 다시 보내면 처음 결과 — 다시 저장 · 감사하지 않는다
    close(admin, key, body).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(id));
    assertThat(audits("= '허용'")).isEqualTo(1);
    assertThat(liveLinks(2)).isEqualTo(1);
  }

  @Test
  void 닫기_권한이_없으면_403이고_열린_채_남으며_거부_감사가_남는다() throws Exception {
    String id = openRecheck();
    // 조직 관리자 역할만 — 내용은 보지만 재확인 닫기 · 요구 쓰기 행위가 없다
    Cookie viewer = flows.workSession(owner, "viewer@example.test", Seeds.ORG_ADMIN_ROLE);

    close(viewer, "{\"id\":\"%s\",\"close\":\"보류\"}".formatted(id))
        .andExpect(status().isForbidden());

    assertThat(count("select count(*) from mlaa.recheck_target where close is null")).isEqualTo(1);
    assertThat(audits("<> '허용'")).isEqualTo(1);
    assertThat(audits("= '허용'")).isZero();
  }

  @Test
  void 이미_닫힌_것을_새_요청으로_다시_닫으면_409이다() throws Exception {
    String id = openRecheck();
    close(admin, "{\"id\":\"%s\",\"close\":\"보류\"}".formatted(id)).andExpect(status().isOk());

    close(admin, "{\"id\":\"%s\",\"close\":\"취소\"}".formatted(id)).andExpect(status().isConflict());

    assertThat(count("select count(*) from mlaa.recheck_target where close = '보류'")).isEqualTo(1);
    // 보류는 링크를 옮기지 않는다
    assertThat(liveLinks(1)).isEqualTo(1);
    assertThat(audits("= '허용'")).isEqualTo(1);
    assertThat(audits("<> '허용'")).isEqualTo(1);
  }

  @Test
  void 갱신한_버전이_기대던_버전_이하이거나_없으면_거부한다() throws Exception {
    String id = openRecheck();

    // 영향받은 기록을 고치지 않았다 — 기대던 버전 1 그대로는 갱신이 아니다
    close(admin, "{\"id\":\"%s\",\"close\":\"갱신함\",\"fix_ver\":1}".formatted(id))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/fix_ver"));
    close(admin, "{\"id\":\"%s\",\"close\":\"갱신함\",\"fix_ver\":9}".formatted(id))
        .andExpect(status().isUnprocessableContent());
    close(admin, "{\"id\":\"%s\",\"close\":\"갱신함\"}".formatted(id))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.recheck_target where close is null")).isEqualTo(1);
    assertThat(audits("<> '허용'")).isEqualTo(3);
  }

  @Test
  void 영향_없음은_이유가_있어야_닫히고_링크를_옮긴다() throws Exception {
    String id = openRecheck();

    close(admin, "{\"id\":\"%s\",\"close\":\"영향 없음\",\"reason\":\"  \"}".formatted(id))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/reason"));
    close(
            admin,
            "{\"id\":\"%s\",\"close\":\"영향 없음\",\"reason\":\"제목만 바뀌어 고칠 것이 없다\"}".formatted(id))
        .andExpect(status().isOk());

    assertThat(
            count(
                "select count(*) from mlaa.recheck_target where close = '영향 없음'"
                    + " and reason = '제목만 바뀌어 고칠 것이 없다'"))
        .isEqualTo(1);
    assertThat(liveLinks(2)).isEqualTo(1);
    assertThat(liveLinks(1)).isZero();
  }

  @Test
  void 목록은_두_기록의_이름과_상태별_수를_함께_주고_닫힌_것_포함이면_상태로_거르지_않는다() throws Exception {
    String list = "/api/v1/projects/" + project + "/recheck-targets";
    String schema = "/api/v1/projects/{project_id}/recheck-targets";
    // 열린 한 줄 — 원인 · 영향받은 기록의 번호 · 지금 제목 · 영향받은 기록의 종류가 줄에 있다(줄마다 기록을 따로 읽지 않는다)
    mvc.perform(get(list).cookie(admin))
        .andExpect(responseSchema(schema))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].cause_no").isNotEmpty())
        .andExpect(jsonPath("$.items[0].cause_title").value("원인 요구 고침"))
        .andExpect(jsonPath("$.items[0].target_kind").value("요구"))
        .andExpect(jsonPath("$.items[0].target_no").isNotEmpty())
        .andExpect(jsonPath("$.items[0].target_title").value("영향받는 요구"))
        .andExpect(jsonPath("$.state_counts.length()").value(5))
        .andExpect(jsonPath("$.state_counts[0].state").value("열림"))
        .andExpect(jsonPath("$.state_counts[0].count").value(1))
        .andExpect(jsonPath("$.state_counts[3].state").value("보류"))
        .andExpect(jsonPath("$.state_counts[3].count").value(0));

    close(admin, "{\"id\":\"%s\",\"close\":\"보류\"}".formatted(openRecheck()))
        .andExpect(status().isOk());

    // 기본은 열린 것만 — 상태별 수는 상태 조건과 상관없이 같은 범위의 셈
    mvc.perform(get(list).cookie(admin))
        .andExpect(jsonPath("$.total").value(0))
        .andExpect(jsonPath("$.state_counts[0].count").value(0))
        .andExpect(jsonPath("$.state_counts[3].count").value(1));
    // 닫힌 것 포함 — 닫힌 줄도 나온다
    mvc.perform(get(list).param("include_closed", "true").cookie(admin))
        .andExpect(responseSchema(schema))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].close").value("보류"));
    // 해결 유형을 함께 고르면 그것이 앞선다
    mvc.perform(get(list).param("include_closed", "true").param("close", "취소").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
  }

  @Test
  void 없는_재확인_대상은_404이다() throws Exception {
    close(admin, "{\"id\":\"%s\",\"close\":\"보류\"}".formatted(UUID.randomUUID()))
        .andExpect(status().isNotFound());
  }
}
