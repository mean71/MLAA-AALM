package dev.mlaa.alm.design.architecture;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.Ids;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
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

/**
 * 아키텍처 설계 조회 — 종류 다섯(요소 · 관계 · 품질 속성 시나리오 · 제약 · 정의서 절 글)이 기록 엔진 위에서 쓰이고, 뷰 셋은 같은 요소 · 관계를 범위만 달리
 * 계산하며(통신만 · 끝을 보이는 조상으로 올림 · 같은 짝은 한 줄), 드라이버는 이어진 결정을 함께 읽고, 아키텍처 정의서는 절 열둘을 기록에서 그린다. 휴지통 · 다른
 * 조직 · 모르는 뷰를 막고, 큰 자료도 한 번의 조회로 읽는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ArchitectureIntegrationTests {

  private static final String VIEWS = "/api/v1/projects/{project_id}/architecture/views/{view}";
  private static final String DRIVERS = "/api/v1/projects/{project_id}/architecture/drivers";
  private static final String STRUCTURE = "/api/v1/projects/{project_id}/architecture/structure";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private String project;
  private String member;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "설계 조직");
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"설계 프로젝트\"}", owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = 'owner@example.test'")) {
      assertThat(row.next()).isTrue();
      member = row.getString(1);
    }
  }

  private ResultActions batch(String items) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records:batch",
            "{\"mode\":\"전부 아니면 없음\",\"items\":[%s]}".formatted(items),
            owner));
  }

  private static String element(UUID id, String title, String kind, String extra) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"아키텍처 요소","title":"%s",
     "field_values":{"ael.kind":"%s","ael.phase":"현행"%s}}
    """
        .formatted(id, id, title, kind, extra);
  }

  private static String relation(UUID id, UUID from, UUID to, String kind, String what) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"아키텍처 관계","title":"%s",
     "field_values":{"arl.from":"%s","arl.to":"%s","arl.kind":"%s","arl.what":"%s"}}
    """
        .formatted(id, id, what, from, to, kind, what);
  }

  private static String parent(UUID id) {
    return ",\"ael.parent\":\"" + id + "\"";
  }

  private JsonNode view(String view, String... params) throws Exception {
    var request = get("/api/v1/projects/" + project + "/architecture/views/" + view).cookie(owner);
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return flows.body(
        mvc.perform(request).andExpect(status().isOk()).andExpect(responseSchema(VIEWS)));
  }

  private static List<String> titles(JsonNode view) {
    List<String> titles = new ArrayList<>();
    view.path("elements").forEach(element -> titles.add(element.path("title").asString()));
    return titles;
  }

  /** 관계를 「출발 → 도착」 이름으로 */
  private static List<String> pairs(JsonNode view) {
    Map<String, String> names = new HashMap<>();
    view.path("elements")
        .forEach(e -> names.put(e.path("id").asString(), e.path("title").asString()));
    List<String> pairs = new ArrayList<>();
    view.path("relations")
        .forEach(r ->
            pairs.add(
                names.get(r.path("from_id").asString())
                    + " → "
                    + names.get(r.path("to_id").asString())));
    return pairs;
  }

  @Test
  void 뷰는_같은_요소와_관계를_범위만_달리_그린다() throws Exception {
    UUID person = Ids.next();
    UUID system = Ids.next();
    UUID outside = Ids.next();
    UUID web = Ids.next();
    UUID server = Ids.next();
    UUID account = Ids.next();
    UUID host = Ids.next();
    UUID shared = Ids.next();
    batch(
            String.join(
                ",",
                element(person, "사용자", "사람", ""),
                element(system, "대상", "대상 시스템", ""),
                element(outside, "인증 서비스", "바깥 시스템", ""),
                element(
                    web,
                    "화면 앱",
                    "컨테이너",
                    parent(system) + ",\"ael.ckind\":\"웹 앱\",\"ael.tech\":\"React\""),
                element(server, "서버 앱", "컨테이너", parent(system) + ",\"ael.ckind\":\"서버 앱\""),
                element(account, "클라우드 계정", "배포 노드", ",\"ael.env\":\"운영\""),
                element(host, "서버", "배포 노드", parent(account) + ",\"ael.env\":\"운영\""),
                element(shared, "이미지 보관", "배포 노드", ",\"ael.env\":\"공용\"")))
        .andExpect(status().isCreated());
    batch(
            String.join(
                ",",
                relation(Ids.next(), person, host, "통신", "화면 요청"),
                relation(Ids.next(), person, host, "통신", "API 요청"),
                relation(Ids.next(), host, outside, "통신", "로그인 확인"),
                relation(Ids.next(), host, shared, "통신", "이미지 받기"),
                relation(Ids.next(), web, server, "허용 의존", "쓰지 않음")))
        .andExpect(status().isCreated());

    // 맥락 — 배포 노드의 통신은 대상 시스템으로 올라가고, 같은 짝 둘은 한 줄로 묶인다
    JsonNode context = view("context");
    assertThat(titles(context)).containsExactly("사용자", "대상", "인증 서비스");
    assertThat(pairs(context)).containsExactly("사용자 → 대상", "대상 → 인증 서비스");
    JsonNode merged = context.path("relations").get(0);
    assertThat(merged.path("merged").asInt()).isEqualTo(2);
    assertThat(merged.path("what").asString()).isEqualTo("화면 요청 · API 요청");

    // 컨테이너 — 컨테이너가 더해지고, 허용 의존은 그리지 않는다
    JsonNode container = view("container");
    assertThat(titles(container)).containsExactly("사용자", "대상", "인증 서비스", "화면 앱", "서버 앱");
    assertThat(pairs(container)).containsExactly("사용자 → 대상", "대상 → 인증 서비스");
    assertThat(container.path("elements").get(3).path("tech").asString()).isEqualTo("React");

    // 배포 — 노드와, 노드와 통신하는 사람 · 바깥 시스템. 환경을 고르면 그 환경의 노드와 조상만
    JsonNode deployment = view("deployment");
    assertThat(titles(deployment)).containsExactly("사용자", "인증 서비스", "클라우드 계정", "서버", "이미지 보관");
    assertThat(deployment.path("environments").toString()).isEqualTo("[\"공용\",\"운영\"]");
    assertThat(pairs(deployment)).containsExactly("사용자 → 서버", "서버 → 인증 서비스", "서버 → 이미지 보관");
    JsonNode operating = view("deployment", "env", "운영");
    assertThat(titles(operating)).containsExactly("사용자", "인증 서비스", "클라우드 계정", "서버");
    assertThat(operating.path("env").asString()).isEqualTo("운영");

    // 휴지통으로 보낸 요소는 빠지고, 그 요소에 닿던 관계도 빠진다
    mvc.perform(
            flows.write("/api/v1/records/" + outside + "/delete", "{\"base_version\":1}", owner))
        .andExpect(status().isOk());
    JsonNode trimmed = view("context");
    assertThat(titles(trimmed)).containsExactly("사용자", "대상");
    assertThat(pairs(trimmed)).containsExactly("사용자 → 대상");
  }

  @Test
  void 드라이버는_시나리오와_제약에_이은_결정을_함께_읽는다() throws Exception {
    UUID scenario = Ids.next();
    UUID constraint = Ids.next();
    UUID box = Ids.next();
    batch(
            String.join(
                ",",
                """
                {"op":"만들기","client_key":"q","record_id":"%s","kind":"품질 속성 시나리오","title":"응답 시간",
                 "field_values":{"qas.attr":"성능","qas.sub":"응답","qas.stimulus":"목록을 연다","qas.response":"목록이 보인다",
                  "qas.target":"2","qas.unit":"초","qas.importance":"상","qas.difficulty":"중","qas.verify":["시험"],"qas.driver":true}}
                """
                    .formatted(scenario),
                """
                {"op":"만들기","client_key":"c","record_id":"%s","kind":"제약","title":"한 사람이 운영",
                 "field_values":{"cns.kind":"조직","cns.driver":true}}
                """
                    .formatted(constraint),
                element(box, "서버 앱", "컨테이너", "")))
        .andExpect(status().isCreated());
    String decision =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            """
                            {"kind":"결정","title":"한 서버로 시작","field_values":{"dec.date":"2026-12-08","dec.owner":"%s"}}
                            """
                                .formatted(member),
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    for (UUID target : List.of(scenario, box)) {
      mvc.perform(
              flows.write(
                  "/api/v1/trace-links",
                  "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                      .formatted(decision, target),
                  owner))
          .andExpect(status().isCreated());
    }
    JsonNode drivers =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/architecture/drivers").cookie(owner))
                .andExpect(status().isOk())
                .andExpect(responseSchema(DRIVERS)));
    JsonNode first = drivers.path("scenarios").get(0);
    assertThat(first.path("no").asString()).isEqualTo("QAS-0001");
    assertThat(first.path("field_values").path("qas.attr").asString()).isEqualTo("성능");
    assertThat(first.path("decisions").get(0).path("title").asString()).isEqualTo("한 서버로 시작");
    assertThat(drivers.path("constraints").get(0).path("decisions").size()).isZero();
    JsonNode linked = drivers.path("decisions").get(0);
    assertThat(linked.path("state").asString()).isEqualTo("제안");
    assertThat(linked.path("date").asString()).isEqualTo("2026-12-08");
    assertThat(linked.path("targets").size()).isEqualTo(2);
    assertThat(drivers.path("risks").size()).isZero();
  }

  @Test
  void 코드_구조는_구조_요소와_허용_의존만_낸다() throws Exception {
    UUID app = Ids.next();
    UUID other = Ids.next();
    UUID module = Ids.next();
    UUID target = Ids.next();
    UUID frame = Ids.next();
    UUID layer = Ids.next();
    batch(
            String.join(
                ",",
                element(app, "서버 앱", "컨테이너", ",\"ael.code_root\":\"apps/api\""),
                element(other, "화면 앱", "컨테이너", ""),
                element(
                    module,
                    "기록",
                    "컴포넌트",
                    ",\"ael.comp_kind\":\"모듈\",\"ael.folder\":\"records\"" + parent(app)),
                element(target, "감사", "컴포넌트", parent(app)),
                element(frame, "계층 틀", "규칙 틀", ""),
                element(layer, "서비스", "계층", parent(frame))))
        .andExpect(status().isCreated());
    batch(
            String.join(
                ",",
                relation(Ids.next(), module, target, "허용 의존", "의존"),
                relation(Ids.next(), module, target, "통신", "호출")))
        .andExpect(status().isCreated());

    JsonNode all = structure();
    assertThat(titles(all)).containsExactly("서버 앱", "화면 앱", "기록", "감사", "계층 틀", "서비스");
    assertThat(pairs(all)).containsExactly("기록 → 감사");
    assertThat(all.path("elements").get(2).path("folder").asString()).isEqualTo("records");
    assertThat(titles(structure("container", other.toString())))
        .containsExactly("화면 앱", "계층 틀", "서비스");

    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");
    mvc.perform(get("/api/v1/projects/" + project + "/architecture/structure").cookie(stranger))
        .andExpect(status().isNotFound());
  }

  private JsonNode structure(String... params) throws Exception {
    var request = get("/api/v1/projects/" + project + "/architecture/structure").cookie(owner);
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return flows.body(
        mvc.perform(request).andExpect(status().isOk()).andExpect(responseSchema(STRUCTURE)));
  }

  @Test
  void 다른_조직과_모르는_뷰는_막는다() throws Exception {
    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");
    mvc.perform(get("/api/v1/projects/" + project + "/architecture/views/context").cookie(stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/" + project + "/architecture/drivers").cookie(stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/" + project + "/documents/아키텍처 정의서").cookie(stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/" + project + "/architecture/views/runtime").cookie(owner))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 큰_자료도_한_번의_조회로_읽는다() throws Exception {
    List<UUID> nodes = new ArrayList<>();
    List<String> items = new ArrayList<>();
    UUID system = Ids.next();
    items.add(element(system, "대상", "대상 시스템", ""));
    for (int i = 0; i < 199; i++) {
      UUID id = Ids.next();
      nodes.add(id);
      items.add(element(id, "노드 " + i, "배포 노드", ",\"ael.env\":\"운영\""));
    }
    batch(String.join(",", items)).andExpect(status().isCreated());
    List<String> relations = new ArrayList<>();
    for (int i = 0; i + 1 < nodes.size(); i++) {
      relations.add(relation(Ids.next(), nodes.get(i), nodes.get(i + 1), "통신", "이음 " + i));
      relations.add(relation(Ids.next(), nodes.get(i + 1), nodes.get(i), "통신", "되돌림 " + i));
    }
    batch(String.join(",", relations)).andExpect(status().isCreated());
    JsonNode deployment = view("deployment");
    assertThat(deployment.path("elements").size()).isEqualTo(199);
    assertThat(deployment.path("relations").size()).isEqualTo(396);
    // 맥락에서는 모두 대상 시스템 안이라 관계가 남지 않는다
    assertThat(view("context").path("relations").size()).isZero();
  }

  @Test
  void 아키텍처_정의서는_절_열둘을_기록에서_그린다() throws Exception {
    UUID person = Ids.next();
    UUID node = Ids.next();
    batch(
            String.join(
                ",",
                element(person, "사용자", "사람", ""),
                element(node, "서버", "배포 노드", ",\"ael.env\":\"운영\",\"ael.provider\":\"클라우드\""),
                """
                {"op":"만들기","client_key":"s1","record_id":"%s","kind":"정의서 절 글","title":"소개와 목표",
                 "description":"요구 · 설계 · 시험을 한 곳에서 잇는다","field_values":{"asc.no":1}}
                """
                    .formatted(Ids.next()),
                """
                {"op":"만들기","client_key":"s12","record_id":"%s","kind":"정의서 절 글","title":"용어",
                 "field_values":{"asc.no":12,"asc.na_reason":"요구 용어집을 그대로 쓴다"}}
                """
                    .formatted(Ids.next())))
        .andExpect(status().isCreated());
    JsonNode document =
        flows.body(
            mvc.perform(get("/api/v1/projects/" + project + "/documents/아키텍처 정의서").cookie(owner))
                .andExpect(status().isOk())
                .andExpect(responseSchema("/api/v1/projects/{project_id}/documents/{form}")));
    JsonNode sections = document.path("sections");
    assertThat(sections.size()).isEqualTo(12);
    assertThat(sections.get(0).path("title").asString()).isEqualTo("1 소개와 목표");
    assertThat(sections.get(0).path("text").asString()).isEqualTo("요구 · 설계 · 시험을 한 곳에서 잇는다");
    assertThat(sections.get(2).path("rows").get(0).path("cells").path("title").asString())
        .isEqualTo("사용자");
    assertThat(sections.get(6).path("rows").get(0).path("cells").path("provider").asString())
        .isEqualTo("클라우드");
    assertThat(sections.get(6).path("rows").get(0).path("empty_reasons").path("spec").asString())
        .isEqualTo("미정");
    assertThat(sections.get(11).path("not_applicable_reason").asString())
        .isEqualTo("해당 없음(검토함) — 요구 용어집을 그대로 쓴다");
    assertThat(document.path("review_copy").asBoolean()).isTrue();
    assertThat(document.path("summary").path("채운 절").asInt()).isEqualTo(3);
    assertThat(document.path("summary").path("해당 없음 절").asInt()).isEqualTo(1);
    assertThat(document.path("summary").path("미정 절").asInt()).isEqualTo(8);
  }
}
