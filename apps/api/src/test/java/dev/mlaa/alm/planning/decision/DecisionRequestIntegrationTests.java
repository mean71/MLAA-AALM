package dev.mlaa.alm.planning.decision;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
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

/** 결정 요청 — 올리기 · 목록의 계산 값 · 일괄 답 · 닫기와 다시 열기 */
@SpringBootTest(properties = "mlaa.rate-limit.org-requests-per-minute=100000")
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DecisionRequestIntegrationTests {

  private static final String CHECKED =
      "{\"client_line_key\":\"b1\",\"jb.text\":\"로그를 봤다\",\"jb.mark\":\"확인함\"}";
  private static final String UNCHECKED =
      "{\"client_line_key\":\"b2\",\"jb.text\":\"보통 그렇다\",\"jb.mark\":\"일반 사실 — 확인 안 함\"}";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"물음 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private String values(String question, String recommendation, String basis, String more) {
    return """
    {"ji.question":"%s","ji.class":"화면","ji.kind":"제품 동작",%s%s
     "opt_lines":[{"client_line_key":"o1","opt.name":"둔다","opt.effect":"바로 낸다"},
                  {"client_line_key":"o2","opt.name":"두지 않는다","opt.effect":"문서 보기에서 낸다","opt.cost":"한 번 더 누른다"}],
     "jb_lines":[%s]}
    """
        .formatted(question, recommendation, more, basis);
  }

  private ResultActions post(String question, String fieldValues, Cookie who) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            "{\"kind\":\"결정 요청\",\"title\":\"%s\",\"field_values\":%s}"
                .formatted(question, fieldValues),
            who));
  }

  private String create(String question) throws Exception {
    return flows
        .body(
            post(question, values(question, "\"ji.reco\":2,", CHECKED, ""), admin)
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private JsonNode item(String id) throws Exception {
    JsonNode page =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/judgment-items").cookie(admin))
                .andExpect(status().isOk()));
    for (JsonNode item : page.path("items")) {
      if (item.path("id").asString().equals(id)) {
        return item;
      }
    }
    throw new AssertionError("목록에 없는 결정 요청 — " + id);
  }

  private ResultActions answer(Cookie who, String id, int version, int choice) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/judgment-answers",
            "{\"answers\":[{\"item_id\":\"%s\",\"item_version\":%d,\"choice\":%d,\"utterance\":\"이렇게 간다\"}]}"
                .formatted(id, version, choice),
            who));
  }

  private ResultActions close(String id, int version, String value) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/records/" + id + "/judgment-close",
            "{\"base_version\":%d,\"close\":%s}"
                .formatted(version, value == null ? "null" : "\"" + value + "\""),
            admin));
  }

  @Test
  void 올린_물음은_열림이고_선택지_번호와_묶음_종류는_서버가_정한다() throws Exception {
    String first = create("목록에 내보내기를 둘까");
    String unchecked =
        flows
            .body(
                post("확인 안 한 근거", values("확인 안 한 근거", "\"ji.reco\":1,", UNCHECKED, ""), admin)
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String none =
        flows
            .body(
                post("추천 못 함", values("추천 못 함", "\"ji.noreco_reason\":\"자료가 없다\",", "", ""), admin)
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    JsonNode shown = item(first);
    assertThat(shown.path("no").asString()).isEqualTo("DQ-0001");
    assertThat(shown.path("status").asString()).isEqualTo("열림");
    JsonNode fields = shown.path("field_values");
    assertThat(fields.path("ji.bundle").asString()).isEqualTo("가");
    assertThat(fields.path("ji.reco").asInt()).isEqualTo(2);
    assertThat(fields.path("opt_lines").get(0).path("opt.no").asString()).isEqualTo("1");
    assertThat(fields.path("opt_lines").get(1).path("opt.no").asString()).isEqualTo("2");
    assertThat(item(unchecked).path("field_values").path("ji.bundle").asString()).isEqualTo("나");
    assertThat(item(unchecked).path("unchecked_count").asInt()).isOne();
    assertThat(item(none).path("field_values").path("ji.bundle").asString()).isEqualTo("다");
    // 기록 하나로도 같은 값을 읽는다 — 추천은 수로 돌아온다
    JsonNode record = flows.body(mvc.perform(get("/api/v1/records/" + first).cookie(admin)));
    assertThat(record.path("field_values").path("ji.reco").isIntegralNumber()).isTrue();

    // 추천에는 근거가, 추천이 없으면 이유가 있어야 하고, 없는 선택지는 추천하지 못한다
    post("근거 없음", values("근거 없음", "\"ji.reco\":1,", "", ""), admin)
        .andExpect(status().isUnprocessableContent());
    post("둘 다 없음", values("둘 다 없음", "", CHECKED, ""), admin)
        .andExpect(status().isUnprocessableContent());
    post("없는 번호", values("없는 번호", "\"ji.reco\":3,", CHECKED, ""), admin)
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 막는_작업은_답이_오기_전까지_사람_답변_대기다() throws Exception {
    String work =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            "{\"kind\":\"WBS 요소\",\"title\":\"화면 짓기\",\"field_values\":"
                                + "{\"wbs.name\":\"화면 짓기\",\"wbs.done\":\"끝\",\"wbs.level\":\"작업 패키지\",\"wbs.order\":1}}",
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String blocking = "\"ji.blocks\":\"" + work + "\",\"ji.blocks_ver\":1,";
    String id =
        flows
            .body(
                post("막는 물음", values("막는 물음", "\"ji.reco\":1,", CHECKED, blocking), admin)
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    JsonNode waiting =
        flows.body(mvc.perform(get("/api/v1/records/" + work + "/work-status").cookie(admin)));
    assertThat(waiting.path("status").asString()).isEqualTo("사람 답변 대기");
    assertThat(waiting.path("waiting_kind").asString()).isEqualTo("사람의 판단");
    assertThat(waiting.path("waiting").asString()).contains("DQ-0001");
    assertThat(item(id).path("blocks").path("id").asString()).isEqualTo(work);

    flows.grantApprover(postgres, admin, project);
    answer(admin, id, 1, 1).andExpect(status().isOk());
    assertThat(
            flows
                .body(mvc.perform(get("/api/v1/records/" + work + "/work-status").cookie(admin)))
                .path("status")
                .asString())
        .isEqualTo("다음 예정");
  }

  @Test
  void 답은_승인_권한이_있는_업무_계정만_하고_바뀐_물음은_기록하지_않는다() throws Exception {
    String id = create("답할 물음");
    // 승인 권한이 없는 계정은 양식이 비고 답하지 못한다
    assertThat(
            flows
                .body(
                    mvc.perform(
                        get("/api/v1/projects/" + project + "/judgment-form").cookie(admin)))
                .path("groups"))
        .isEmpty();
    answer(admin, id, 1, 1).andExpect(status().isForbidden());
    answer(owner, id, 1, 1).andExpect(status().isForbidden());

    flows.grantApprover(postgres, admin, project);
    JsonNode form =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/judgment-form").cookie(admin))
                .andExpect(status().isOk()));
    JsonNode asked = form.path("groups").get(0).path("items").get(0);
    assertThat(form.path("groups").get(0).path("bundle").asString()).isEqualTo("가");
    assertThat(asked.path("reco").asInt()).isEqualTo(2);
    assertThat(asked.path("options").get(1).path("line_id").asInt()).isEqualTo(2);

    assertThat(flows.body(answer(admin, id, 2, 1)).path("results").get(0).path("result").asString())
        .isEqualTo("물음이 바뀜 — 다시 보기");
    assertThat(flows.body(answer(admin, id, 1, 9)).path("results").get(0).path("result").asString())
        .isEqualTo("거부됨");
    assertThat(flows.body(answer(admin, id, 1, 1)).path("results").get(0).path("result").asString())
        .isEqualTo("기록됨");

    JsonNode answered = item(id);
    assertThat(answered.path("status").asString()).isEqualTo("답함");
    assertThat(answered.path("answer").path("choice").asInt()).isOne();
    assertThat(answered.path("answer").path("same_as_reco").asBoolean()).isFalse();
    assertThat(answered.path("answer").path("utterance").asString()).isEqualTo("이렇게 간다");
    assertThat(Seeds.count(postgres, "select count(*) from mlaa.response_batch")).isOne();
    // 한 번 답한 물음에는 다시 답하지 않는다
    assertThat(flows.body(answer(admin, id, 1, 2)).path("results").get(0).path("result").asString())
        .isEqualTo("거부됨");
  }

  @Test
  void 답한_물음을_출처로_이은_결정이_있으면_결정됨이다() throws Exception {
    String id = create("결정으로 이을 물음");
    flows.grantApprover(postgres, admin, project);
    answer(admin, id, 1, 2).andExpect(status().isOk());
    String member;
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'admin@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
    String decision =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            """
                            {"kind":"결정","title":"이은 결정","field_values":{"dec.date":"2026-12-10","dec.owner":"%s",
                             "dec.context":"물음의 답","dcl_lines":[{"client_line_key":"c1","dcl.text":"두지 않는다"}]}}
                            """
                                .formatted(member),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"출처\"}"
                    .formatted(decision, id),
                admin))
        .andExpect(status().isCreated());
    assertThat(item(id).path("status").asString()).isEqualTo("결정됨");
  }

  @Test
  void 보류는_다시_열고_취소는_끝이며_닫을_때_다른_것은_바꾸지_않는다() throws Exception {
    String id = create("닫을 물음");
    close(id, 1, "보류").andExpect(status().isOk());
    assertThat(item(id).path("status").asString()).isEqualTo("보류");
    assertThat(item(id).path("field_values").path("opt_lines")).hasSize(2);

    // 닫은 채로는 고치지 못한다
    String edit = values("고친 물음", "\"ji.reco\":2,", CHECKED, "\"ji.close\":\"보류\",");
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                "{\"base_version\":2,\"title\":\"고친 물음\",\"field_values\":" + edit + "}",
                admin))
        .andExpect(status().isUnprocessableContent());

    close(id, 2, null).andExpect(status().isOk());
    assertThat(item(id).path("status").asString()).isEqualTo("열림");
    close(id, 2, "취소").andExpect(status().isConflict());
    close(id, 3, "취소").andExpect(status().isOk());
    close(id, 4, null).andExpect(status().isUnprocessableContent());
    assertThat(item(id).path("status").asString()).isEqualTo("취소");
  }
}
