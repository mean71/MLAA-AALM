package dev.mlaa.alm.design.interfaces;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.Ids;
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
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 인터페이스 설계 조회 — 종류 API · API 칸 · 오류 코드 · 조회 정의를 일괄 쓰기로 싣고, 현황 · 경로 목록(찾기 · 거르기 · 쪽) · 조회 정의와 짝 · 오류 코드의
 * 쓰는 경로 수 · 인터페이스 하나(칸 · 오류 코드 · 짝)를 계약대로 읽는다. 다른 조직 · 볼 수 없는 프로젝트는 404, API가 아닌 기록은 422.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class InterfaceIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private String project;
  private final UUID notFound = Ids.next();
  private final UUID listApi = Ids.next();
  private final UUID createApi = Ids.next();
  private final UUID query = Ids.next();
  private final UUID error = Ids.next();

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "인터페이스 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(
                        flows.write("/api/v1/projects", "{\"name\":\"인터페이스 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 오류 코드 둘 · 조회 정의 하나 · API 둘(하나만 오류 코드 줄) · API 칸 셋을 한 요청으로 — 앞 건을 뒤 건이 가리킨다
    String items =
        String.join(
            ",",
            create(
                "e1",
                error,
                "오류 코드",
                "not_visible",
                "\"erc.code\":\"not_visible\",\"erc.http\":\"404\",\"erc.message\":\"찾을 수 없습니다\""),
            create(
                "e2",
                notFound,
                "오류 코드",
                "rate_limited",
                "\"erc.code\":\"rate_limited\",\"erc.http\":\"429\",\"erc.message\":\"요청이 너무 잦습니다\""),
            create(
                "q1",
                query,
                "조회 정의",
                "기록 목록",
                "\"qry.purpose\":\"기록 목록 — 보기 권한이 있는 사람\",\"qry.scope\":\"보기 권한이 있는 기록만\""),
            create(
                "a1",
                listApi,
                "API",
                "기록 목록",
                "\"api.method\":\"GET\",\"api.path\":\"/api/v1/projects/{project_id}/records\",\"api.tag\":\"기록\","
                    + "\"api.perm\":\"P-VIEW-CONTENT\",\"ape_lines\":[{\"ape.err\":\""
                    + error
                    + "\"}]"),
            create(
                "a2",
                createApi,
                "API",
                "기록 만들기",
                "\"api.method\":\"POST\",\"api.path\":\"/api/v1/projects/{project_id}/records\",\"api.tag\":\"기록\""),
            create(
                "f1",
                Ids.next(),
                "API 칸",
                "project_id",
                field(listApi, "경로", null, "project_id", "글자", true)),
            create(
                "f2",
                Ids.next(),
                "API 칸",
                "items",
                field(listApi, "응답 본문", "200", "items", "목록(묶음)", true)),
            create(
                "f3",
                Ids.next(),
                "API 칸",
                "q",
                field(listApi, "질의", null, "q", "글자", false)));
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records:batch",
                "{\"mode\":\"전부 아니면 없음\",\"items\":[" + items + "]}",
                admin))
        .andExpect(status().isOk());
    // 짝 — 기록 목록 API가 조회 정의를 쓴다
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                    .formatted(listApi, query),
                admin))
        .andExpect(status().isCreated());
  }

  private static String create(String key, UUID id, String kind, String title, String values) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"%s","title":"%s","field_values":{%s}}
    """
        .formatted(key, id, kind, title, values);
  }

  private static String field(
      UUID api, String loc, String status, String name, String type, boolean required) {
    return "\"apf.api\":\"%s\",\"apf.loc\":\"%s\",%s\"apf.name\":\"%s\",\"apf.type\":\"%s\",\"apf.required\":%s"
        .formatted(
            api,
            loc,
            status == null ? "" : "\"apf.status\":\"" + status + "\",",
            name,
            type,
            required);
  }

  private JsonNode read(String path, String... params) throws Exception {
    var request = get(path).cookie(admin);
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return flows.body(mvc.perform(request).andExpect(status().isOk()));
  }

  @Test
  void 현황은_열_때_계산한다() throws Exception {
    String path = "/api/v1/projects/" + project + "/interfaces/summary";
    mvc.perform(get(path).cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/interfaces/summary"));
    JsonNode summary = read(path);
    assertThat(summary.path("queries").asInt()).isEqualTo(1);
    assertThat(summary.path("queries_paired").asInt()).isEqualTo(1);
    assertThat(summary.path("apis").asInt()).isEqualTo(2);
    assertThat(summary.path("apis_paired").asInt()).isEqualTo(1);
    assertThat(summary.path("apis_with_body").asInt()).isEqualTo(1);
    assertThat(summary.path("request_fields").asInt()).isEqualTo(2);
    assertThat(summary.path("response_fields").asInt()).isEqualTo(1);
    assertThat(summary.path("response_fields_without_source").asInt()).isEqualTo(1);
    assertThat(summary.path("error_codes").asInt()).isEqualTo(2);
    assertThat(summary.path("apis_without_errors").asInt()).isEqualTo(1);
    assertThat(summary.path("tags").get(0).path("name").asString()).isEqualTo("기록");
    // 소속 모듈이 빈 API는 이름 없는 묶음 하나로 센다(화면의 「모듈 미정」)
    assertThat(summary.path("modules").get(0).has("name")).isFalse();
    assertThat(summary.path("modules").get(0).path("count").asInt()).isEqualTo(2);
  }

  @Test
  void 경로_목록은_찾고_거르고_나눈다() throws Exception {
    String path = "/api/v1/projects/" + project + "/interfaces";
    mvc.perform(get(path).cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/interfaces"));
    JsonNode all = read(path);
    assertThat(all.path("total").asInt()).isEqualTo(2);
    // 차례는 묶음 → 경로 → 메서드(GET이 POST보다 앞)
    assertThat(all.path("items").get(0).path("method").asString()).isEqualTo("GET");
    JsonNode first = all.path("items").get(0);
    assertThat(first.path("pairs").get(0).path("id").asString()).isEqualTo(query.toString());
    assertThat(first.path("request_fields").asInt()).isEqualTo(2);
    assertThat(first.path("response_fields").asInt()).isEqualTo(1);
    assertThat(first.path("errors").asInt()).isEqualTo(1);
    assertThat(first.path("state").asString()).isEqualTo("초안");
    assertThat(read(path, "method", "POST").path("total").asInt()).isEqualTo(1);
    assertThat(read(path, "pair", "없음").path("items").get(0).path("id").asString())
        .isEqualTo(createApi.toString());
    assertThat(read(path, "q", "만들기").path("total").asInt()).isEqualTo(1);
    assertThat(read(path, "tag", "없는 묶음").path("total").asInt()).isZero();
    JsonNode paged = read(path, "size", "25", "page", "2");
    assertThat(paged.path("items").size()).isZero();
    assertThat(paged.path("total").asInt()).isEqualTo(2);
    mvc.perform(get(path).param("method", "FETCH").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(path).param("size", "500").cookie(admin))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 조회_정의는_짝지은_경로와_함께_읽는다() throws Exception {
    String path = "/api/v1/projects/" + project + "/interfaces/queries";
    mvc.perform(get(path).cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/interfaces/queries"));
    JsonNode page = read(path);
    assertThat(page.path("total").asInt()).isEqualTo(1);
    JsonNode item = page.path("items").get(0);
    assertThat(item.path("no").asString()).startsWith("QRY-");
    assertThat(item.path("apis").get(0).path("method").asString()).isEqualTo("GET");
    assertThat(read(path, "pair", "없음").path("total").asInt()).isZero();
  }

  @Test
  void 오류_코드는_쓰는_경로_수를_센다() throws Exception {
    String path = "/api/v1/projects/" + project + "/interfaces/error-codes";
    mvc.perform(get(path).cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/interfaces/error-codes"));
    JsonNode page = read(path);
    assertThat(page.path("total").asInt()).isEqualTo(2);
    assertThat(page.path("items").get(0).path("code").asString()).isEqualTo("not_visible");
    assertThat(page.path("items").get(0).path("apis").asInt()).isEqualTo(1);
    assertThat(page.path("items").get(1).path("apis").asInt()).isZero();
  }

  @Test
  void 인터페이스_하나는_칸과_오류_코드와_짝을_한_번에() throws Exception {
    String path = "/api/v1/records/" + listApi + "/interface";
    mvc.perform(get(path).cookie(admin))
        .andExpect(responseSchema("/api/v1/records/{record_id}/interface"));
    JsonNode detail = read(path);
    assertThat(detail.path("no").asString()).startsWith("API-");
    // 칸은 위치 순 — 경로 · 질의 · 응답 본문
    assertThat(detail.path("fields").get(0).path("loc").asString()).isEqualTo("경로");
    assertThat(detail.path("fields").get(1).path("loc").asString()).isEqualTo("질의");
    assertThat(detail.path("fields").get(2).path("status").asString()).isEqualTo("200");
    assertThat(detail.path("fields").get(0).path("required").asBoolean()).isTrue();
    assertThat(detail.path("errors").get(0).path("message").asString()).isEqualTo("찾을 수 없습니다");
    assertThat(detail.path("pairs").get(0).path("id").asString()).isEqualTo(query.toString());
    // API가 아닌 기록은 422, 없는 기록은 404
    mvc.perform(get("/api/v1/records/" + query + "/interface").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + Ids.next() + "/interface").cookie(admin))
        .andExpect(status().isNotFound());
  }

  @Test
  void 다른_조직은_보지_못한다() throws Exception {
    Cookie other = flows.ownerSession("other@example.test", "다른 조직");
    mvc.perform(get("/api/v1/projects/" + project + "/interfaces/summary").cookie(other))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("not_visible"));
    mvc.perform(get("/api/v1/projects/" + project + "/interfaces").cookie(other))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + listApi + "/interface").cookie(other))
        .andExpect(status().isNotFound());
  }
}
