package dev.mlaa.alm.design.detailed;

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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 상세 설계 · 권한 매트릭스 — 종류 「프로그램 설계」 · 「상태 전이」 · 「권한 설계」가 기록 엔진 위에서 도는가, 현황의 수와 살필 것은 조회 때 센 값인가, 권한
 * 매트릭스는 권한 설계 기록 하나를 한 번에 읽는가(역할 「*」 셀 · 역할 없는 행위), 볼 수 없는 프로젝트 · 휴지통의 기록은 보이지 않는가.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DetailedDesignIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private String project;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "설계 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"설계 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private String create(String body) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects/" + project + "/records", body, admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private static final String AUTHZ =
      """
      {"kind":"권한 설계","title":"쇼핑몰 권한 정의서","field_values":{"azd.system":"쇼핑몰",
       "azr_lines":[{"azr.id":"R-ADMIN","azr.name":"관리자","azr.scope":"서비스"},
                    {"azr.id":"R-AGENT","azr.name":"상담원","azr.scope":"서비스","azr.duty":"주문 문의"}],
       "aza_lines":[{"aza.id":"P-ORDER-VIEW","aza.name":"주문 보기","aza.human_only":false,"aza.agent":"예","aza.agent_rule":"읽기만"},
                    {"aza.id":"P-ORDER-CANCEL","aza.name":"주문 취소","aza.human_only":true,"aza.agent":"아니오"},
                    {"aza.id":"P-REFUND","aza.name":"환불","aza.human_only":true,"aza.agent":"아니오"},
                    {"aza.id":"P-AUTH-METHOD","aza.name":"자기 인증 수단","aza.human_only":true,"aza.agent":"아니오"}],
       "azc_lines":[{"azc.action":"P-ORDER-VIEW","azc.role":"R-ADMIN","azc.value":"예"},
                    {"azc.action":"P-ORDER-VIEW","azc.role":"R-AGENT","azc.value":"예"},
                    {"azc.action":"P-ORDER-CANCEL","azc.role":"R-ADMIN","azc.value":"예"},
                    {"azc.action":"P-ORDER-CANCEL","azc.role":"R-AGENT","azc.value":"조건","azc.rule":"본인 담당 주문만"},
                    {"azc.action":"P-REFUND","azc.role":"R-AGENT","azc.value":"아니오","azc.reason":"돈이 움직임"},
                    {"azc.action":"P-AUTH-METHOD","azc.role":"*","azc.value":"조건","azc.rule":"자기 계정의 수단만"}]}}
      """;

  private JsonNode matrix(String... params) throws Exception {
    var request = get("/api/v1/projects/" + project + "/authz-designs/matrix").cookie(admin);
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return flows.body(mvc.perform(request).andExpect(status().isOk()));
  }

  @Test
  void 권한_매트릭스는_권한_설계_기록_하나를_한_번에_읽는다() throws Exception {
    JsonNode empty = matrix();
    assertThat(empty.path("design").isMissingNode() || empty.path("design").isNull()).isTrue();
    assertThat(empty.path("roles").size()).isZero();

    String id = create(AUTHZ);
    JsonNode m = matrix();
    assertThat(m.path("design").path("id").asString()).isEqualTo(id);
    assertThat(m.path("design").path("no").asString()).startsWith("AZD-");
    assertThat(m.path("design").path("system").asString()).isEqualTo("쇼핑몰");
    assertThat(m.path("design").path("state").asString()).isEqualTo("초안");
    assertThat(m.path("designs").size()).isEqualTo(1);
    assertThat(m.path("actions").size()).isEqualTo(4);
    assertThat(m.path("cells").size()).isEqualTo(6);
    // 줄 차례는 실은 차례 그대로
    assertThat(m.path("actions").get(0).path("action_id").asString()).isEqualTo("P-ORDER-VIEW");
    // 수: 예 3 · 조건 2 · 아니오 1, 역할 없는 행위 = 환불(아니오 하나뿐)
    JsonNode counts = m.path("counts");
    assertThat(counts.path("yes").asInt()).isEqualTo(3);
    assertThat(counts.path("conditional").asInt()).isEqualTo(2);
    assertThat(counts.path("no").asInt()).isEqualTo(1);
    assertThat(counts.path("no_role").asInt()).isEqualTo(1);
    assertThat(m.path("actions").get(2).path("no_role").asBoolean()).isTrue();
    // 역할마다 셈 — 모든 역할 「*」 셀은 역할마다 한 번씩 셈에 든다
    JsonNode agent = m.path("roles").get(1);
    assertThat(agent.path("role_id").asString()).isEqualTo("R-AGENT");
    assertThat(agent.path("yes").asInt()).isEqualTo(1);
    assertThat(agent.path("conditional").asInt()).isEqualTo(2);
    // 조건 셀의 조건 글이 그대로 온다
    assertThat(m.path("cells").get(3).path("rule").asString()).isEqualTo("본인 담당 주문만");
    // 고른 기록으로도 같은 응답
    assertThat(matrix("record_id", id).path("design").path("id").asString()).isEqualTo(id);
  }

  @Test
  void 조건_셀에_조건_글이_없으면_그_칸을_짚어_422로_막는다() throws Exception {
    String body = AUTHZ.replace(",\"azc.rule\":\"본인 담당 주문만\"", "");
    assertThat(body).isNotEqualTo(AUTHZ);
    mvc.perform(flows.write("/api/v1/projects/" + project + "/records", body, admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/azc_lines/3/azc.rule"));
    // 아무것도 저장되지 않았다
    assertThat(matrix().path("roles").size()).isZero();
  }

  @Test
  void 셀의_역할과_행위는_그_버전에_있어야_하고_역할만_모든_역할을_받는다() throws Exception {
    String role =
        AUTHZ.replace(
            "\"azc.action\":\"P-REFUND\",\"azc.role\":\"R-AGENT\"",
            "\"azc.action\":\"P-REFUND\",\"azc.role\":\"R-NONE\"");
    assertThat(role).isNotEqualTo(AUTHZ);
    mvc.perform(flows.write("/api/v1/projects/" + project + "/records", role, admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/azc_lines/4/azc.role"));
    String action =
        AUTHZ.replace(
            "\"azc.action\":\"P-REFUND\",\"azc.role\":\"R-AGENT\"",
            "\"azc.action\":\"P-NONE\",\"azc.role\":\"R-AGENT\"");
    mvc.perform(flows.write("/api/v1/projects/" + project + "/records", action, admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/azc_lines/4/azc.action"));
    // 아무것도 저장되지 않았다 — 「*」 셀이 든 원래 자료는 그대로 받는다
    assertThat(matrix().path("roles").size()).isZero();
    create(AUTHZ);
    assertThat(matrix().path("roles").size()).isEqualTo(2);
  }

  @Test
  void 없는_기록이나_남의_프로젝트는_없는_것으로_답한다() throws Exception {
    create(AUTHZ);
    mvc.perform(
            get("/api/v1/projects/" + project + "/authz-designs/matrix")
                .param("record_id", "00000000-0000-4000-8000-000000000001")
                .cookie(admin))
        .andExpect(status().isNotFound());
    Cookie stranger = flows.ownerSession("other@example.test", "다른 조직");
    mvc.perform(get("/api/v1/projects/" + project + "/authz-designs/matrix").cookie(stranger))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"));
    mvc.perform(get("/api/v1/projects/" + project + "/detailed-design/summary").cookie(stranger))
        .andExpect(status().isNotFound());
  }

  @Test
  void 휴지통의_권한_설계는_행렬과_현황에서_빠진다() throws Exception {
    String id = create(AUTHZ);
    mvc.perform(flows.write("/api/v1/records/" + id + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    JsonNode m = matrix();
    assertThat(m.path("design").isMissingNode() || m.path("design").isNull()).isTrue();
    mvc.perform(
            get("/api/v1/projects/" + project + "/authz-designs/matrix")
                .param("record_id", id)
                .cookie(admin))
        .andExpect(status().isNotFound());
    JsonNode summary =
        flows.body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/detailed-design/summary").cookie(admin))
                .andExpect(status().isOk()));
    assertThat(summary.path("authz_designs").asInt()).isZero();
  }

  @Test
  void 현황은_상태_전이의_살필_것과_프로그램_수를_조회_때_센다() throws Exception {
    create(
        """
        {"kind":"상태 전이","title":"주문","field_values":{
         "sts_lines":[{"sts.name":"접수","sts.start":true,"sts.end":false},
                      {"sts.name":"배송","sts.start":false,"sts.end":false},
                      {"sts.name":"보류","sts.start":false,"sts.end":false},
                      {"sts.name":"완료","sts.start":false,"sts.end":true}],
         "stt_lines":[{"stt.from":"(없음)","stt.event":"주문","stt.to":"접수"},
                      {"stt.from":"접수","stt.event":"출고","stt.to":"배송","stt.perm":"P-SHIP"},
                      {"stt.from":"배송","stt.event":"수령","stt.cond":"수령 확인","stt.to":"완료"}]}}
        """);
    create(
        """
        {"kind":"프로그램 설계","title":"orders/OrderService.java","description":"주문 상태를 바꾼다",
         "field_values":{"pgm.logic":"출고 → 배송"}}
        """);
    JsonNode summary =
        flows.body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/detailed-design/summary").cookie(admin))
                .andExpect(status().isOk()));
    assertThat(summary.path("programs").asInt()).isEqualTo(1);
    assertThat(summary.path("programs_without_location").asInt()).isEqualTo(1);
    assertThat(summary.path("state_machines").asInt()).isEqualTo(1);
    assertThat(summary.path("states").asInt()).isEqualTo(4);
    assertThat(summary.path("transitions").asInt()).isEqualTo(3);
    // 보류: 들어오는 전이도 나가는 전이도 없음
    assertThat(summary.path("unreachable_states").asInt()).isEqualTo(1);
    assertThat(summary.path("dead_end_states").asInt()).isEqualTo(1);
    assertThat(summary.path("transitions_without_test").asInt()).isEqualTo(3);
    assertThat(summary.path("checks").get(0).path("unreachable").get(0).asString()).isEqualTo("보류");
    assertThat(summary.path("checks").get(0).path("tested").asBoolean()).isFalse();
    assertThat(summary.path("sequences").asInt()).isZero();
    // 프로그램 설계의 칸마다 채운 수 — 맡은 일 · 입력 · 처리 로직 · 출력 · 예외 처리 · 성능 고려 차례
    assertThat(summary.path("program_fields").size()).isEqualTo(6);
    assertThat(summary.path("program_fields").get(0).path("label").asString()).isEqualTo("맡은 일");
    assertThat(summary.path("program_fields").get(0).path("filled").asInt()).isEqualTo(1);
    assertThat(summary.path("programs_tested").asInt()).isZero();
  }

  @Test
  void 프로그램의_놓이는_자리를_적으면_구현_위치_없는_수에서_빠지고_다른_종류는_가리키지_못한다() throws Exception {
    String module =
        create(
            """
            {"kind":"아키텍처 요소","title":"주문 모듈","field_values":{
             "ael.kind":"컴포넌트","ael.phase":"목표","ael.comp_kind":"모듈","ael.folder":"orders"}}
            """);
    create(
        """
        {"kind":"프로그램 설계","title":"OrderService","field_values":{"pgm.module":"%s","pgm.kind":"서비스"}}
        """
            .formatted(module));
    JsonNode summary =
        flows.body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/detailed-design/summary").cookie(admin))
                .andExpect(status().isOk()));
    assertThat(summary.path("programs").asInt()).isEqualTo(1);
    assertThat(summary.path("programs_without_location").asInt()).isZero();
    // 대상 테이블 칸은 테이블 기록만 받는다
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                """
                {"kind":"상태 전이","title":"주문","field_values":{"stm.table":"%s"}}
                """
                    .formatted(module),
                admin))
        .andExpect(status().isUnprocessableContent());
  }
}
