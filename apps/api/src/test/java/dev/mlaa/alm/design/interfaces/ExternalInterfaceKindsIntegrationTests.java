package dev.mlaa.alm.design.interfaces;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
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

/** 외부 연계 — 종류 「외부 연계」 · 「전문 항목」이 기록 엔진 위에서 도는가, 전문 항목은 외부 연계를 가리키는 제 기록인가. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ExternalInterfaceKindsIntegrationTests {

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

  @Test
  void 상대_시스템과_방향_방식이_있어야_하고_전문_항목은_외부_연계를_가리킨다() throws Exception {
    String partner = create("아키텍처 요소", "메일 서비스", "\"ael.kind\":\"바깥 시스템\",\"ael.phase\":\"현행\"");
    String base = "\"ext.partner\":\"" + partner + "\",\"ext.dir\":\"보냄\",\"ext.method\":\"API\"";
    String ext = create("외부 연계", "메일 보내기", base + ",\"ext.proto\":\"HTTPS\"");
    assertThat(record(ext).path("no").asString()).isEqualTo("EXT-0001");
    String field =
        create(
            "전문 항목",
            "받는 주소",
            "\"exf.ext\":\""
                + ext
                + "\",\"exf.order\":1,\"exf.name\":\"받는 주소\",\"exf.type\":\"문자\",\"exf.required\":true");
    assertThat(record(field).path("no").asString()).isEqualTo("EXF-00001");

    rejected("외부 연계", "방향 없음", "\"ext.partner\":\"" + partner + "\",\"ext.method\":\"API\"");
    rejected("외부 연계", "없는 방식", base.replace("\"API\"", "\"팩스\""));
    rejected(
        "전문 항목",
        "요소를 가리킴",
        "\"exf.ext\":\""
            + partner
            + "\",\"exf.order\":1,\"exf.name\":\"x\",\"exf.type\":\"문자\",\"exf.required\":false");
    assertThat(total("외부 연계")).isEqualTo(1);
    assertThat(total("전문 항목")).isEqualTo(1);
  }

  @Test
  void 지우면_휴지통에서_복원할_수_있고_쓰기_권한이_없는_계정은_거절된다() throws Exception {
    String partner = create("아키텍처 요소", "메일 서비스", "\"ael.kind\":\"바깥 시스템\",\"ael.phase\":\"현행\"");
    String values = "\"ext.partner\":\"" + partner + "\",\"ext.dir\":\"받음\",\"ext.method\":\"파일\"";
    String ext = create("외부 연계", "파일 받기", values);
    mvc.perform(flows.write("/api/v1/records/" + ext + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    assertThat(total("외부 연계")).isZero();
    mvc.perform(flows.write("/api/v1/records/" + ext + "/restore", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    assertThat(total("외부 연계")).isEqualTo(1);
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records", body("외부 연계", "x", values), viewer))
        .andExpect(status().isForbidden());
  }

  private JsonNode links(String id, String side) throws Exception {
    return flows.body(
        mvc.perform(
                get("/api/v1/records/" + id + "/interface/links")
                    .param("side", side)
                    .cookie(viewer))
            .andExpect(status().isOk()));
  }

  @Test
  void 외부_연계의_이어진_기록은_위아래로_가르고_전문_항목은_빼고_읽는다() throws Exception {
    String partner = create("아키텍처 요소", "메일 서비스", "\"ael.kind\":\"바깥 시스템\",\"ael.phase\":\"현행\"");
    String ext =
        create(
            "외부 연계",
            "메일 보내기",
            "\"ext.partner\":\"" + partner + "\",\"ext.dir\":\"보냄\",\"ext.method\":\"API\"");
    create(
        "전문 항목",
        "받는 주소",
        "\"exf.ext\":\""
            + ext
            + "\",\"exf.order\":1,\"exf.name\":\"받는 주소\",\"exf.type\":\"문자\",\"exf.required\":true");
    String query =
        create("조회 정의", "메일 보낼 계정", "\"qry.purpose\":\"인증 메일을 받을 계정\",\"qry.scope\":\"그 계정만\"");
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                    .formatted(ext, query),
                admin))
        .andExpect(status().isCreated());

    String path = "/api/v1/records/" + ext + "/interface/links";
    mvc.perform(get(path).param("side", "up").cookie(viewer))
        .andExpect(responseSchema("/api/v1/records/{record_id}/interface/links"));
    // 위쪽 — 따르는 조회 정의, 이 연계가 가리킴
    JsonNode up = links(ext, "up");
    assertThat(up.path("total").asInt()).isEqualTo(1);
    assertThat(up.path("items").get(0).path("id").asString()).isEqualTo(query);
    assertThat(up.path("items").get(0).path("direction").asString()).isEqualTo("out");
    // 아래쪽 — 상대 시스템 요소는 남고, 연계에 딸린 전문 항목은 빠진다
    JsonNode down = links(ext, "down");
    assertThat(down.path("total").asInt()).isEqualTo(1);
    assertThat(down.path("items").get(0).path("id").asString()).isEqualTo(partner);
    // 인터페이스 하나(본문)는 여전히 API만 — 외부 연계는 422, 다른 종류의 이어진 기록도 422
    mvc.perform(get("/api/v1/records/" + ext + "/interface").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + query + "/interface/links").cookie(admin))
        .andExpect(status().isUnprocessableContent());
  }
}
