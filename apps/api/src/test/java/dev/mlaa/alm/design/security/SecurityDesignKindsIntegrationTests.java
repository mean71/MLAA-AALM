package dev.mlaa.alm.design.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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

/** 보안 설계 — 종류 「자산」 · 「신뢰 경계」 · 「위협」 · 「대응책」이 기록 엔진 위에서 도는가, 위협 ↔ 대응책은 「대응」 연결(대응책 → 위협)만 받는가. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class SecurityDesignKindsIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private Cookie viewer;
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
    viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, viewer, Seeds.VIEWER_ROLE, project);
  }

  private String body(String kind, String title, String values) {
    return "{\"kind\":\"%s\",\"title\":\"%s\",\"field_values\":{%s}}"
        .formatted(kind, title, values);
  }

  private String create(String kind, String title, String values) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        body(kind, title, values),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private void rejected(String kind, String title, String values) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records", body(kind, title, values), admin))
        .andExpect(status().isUnprocessableContent());
  }

  private JsonNode record(String id) throws Exception {
    return flows.body(
        mvc.perform(get("/api/v1/records/" + id).cookie(admin)).andExpect(status().isOk()));
  }

  private int total(String kind) throws Exception {
    return flows
        .body(
            mvc.perform(
                    get("/api/v1/projects/" + project + "/records")
                        .param("kind", kind)
                        .cookie(admin))
                .andExpect(status().isOk()))
        .path("total")
        .asInt();
  }

  private void link(String from, String to, String kind, int expected) throws Exception {
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"%s\"}"
                    .formatted(from, to, kind),
                admin))
        .andExpect(status().is(expected));
  }

  private static final String THREAT_VALUES =
      "\"thr.stride\":\"위장\",\"thr.scenario\":\"세션을 훔쳐 승인한다\",\"thr.likely\":\"중\",\"thr.impact\":\"상\"";

  @Test
  void 네_종류를_만들면_번호가_붙고_필수와_코드_값과_가리키는_종류를_검사한다() throws Exception {
    String asset = create("자산", "회원 정보", "\"ast.kind\":\"데이터\",\"ast.sens\":\"개인정보\"");
    String boundary = create("신뢰 경계", "바깥과 서버", "");
    String threat = create("위협", "세션 탈취", THREAT_VALUES + ",\"thr.asset\":\"" + asset + "\"");
    String measure = create("대응책", "세션 만료", "\"ctm.kind\":\"예방\"");
    assertThat(record(asset).path("no").asString()).isEqualTo("AS-0001");
    assertThat(record(boundary).path("no").asString()).isEqualTo("TB-0001");
    assertThat(record(threat).path("no").asString()).isEqualTo("TH-0001");
    assertThat(record(measure).path("no").asString()).isEqualTo("CT-0001");

    rejected("자산", "민감도 없음", "\"ast.kind\":\"데이터\"");
    rejected("대응책", "없는 값", "\"ctm.kind\":\"막기\"");
    rejected("위협", "자산 아닌 것을 가리킴", THREAT_VALUES + ",\"thr.asset\":\"" + boundary + "\"");
    assertThat(total("자산")).isEqualTo(1);
    assertThat(total("위협")).isEqualTo(1);
  }

  @Test
  void 대응_연결은_대응책에서_위협으로만_잇고_경계는_요소를_담는다() throws Exception {
    String threat = create("위협", "세션 탈취", THREAT_VALUES);
    String measure = create("대응책", "세션 만료", "\"ctm.kind\":\"예방\"");
    String boundary = create("신뢰 경계", "바깥과 서버", "");
    String element = create("아키텍처 요소", "서버 앱", "\"ael.kind\":\"컨테이너\",\"ael.phase\":\"현행\"");
    link(threat, measure, "대응", 422);
    link(measure, boundary, "대응", 422);
    link(measure, threat, "대응", 201);
    link(boundary, element, "포함", 201);
    JsonNode incoming =
        flows.body(
            mvc.perform(
                    get("/api/v1/records/" + threat + "/trace-links")
                        .param("direction", "in")
                        .cookie(admin))
                .andExpect(status().isOk()));
    assertThat(incoming.path("items").size()).isEqualTo(1);
  }

  @Test
  void 고치면_새_버전이_되고_쓰기_권한이_없는_계정은_거절된다() throws Exception {
    String measure = create("대응책", "세션 만료", "\"ctm.kind\":\"예방\"");
    String update =
        "{\"base_version\":1,\"title\":\"세션 만료 30분\",\"field_values\":{\"ctm.kind\":\"탐지\"}}";
    mvc.perform(flows.put("/api/v1/records/" + measure, update, admin)).andExpect(status().isOk());
    assertThat(record(measure).path("version").asInt()).isEqualTo(2);
    mvc.perform(flows.put("/api/v1/records/" + measure, update, admin))
        .andExpect(status().isConflict());
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                body("자산", "x", "\"ast.kind\":\"데이터\",\"ast.sens\":\"공개\""),
                viewer))
        .andExpect(status().isForbidden());
    assertThat(total("자산")).isZero();
  }
}
