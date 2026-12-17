package dev.mlaa.alm.design.data;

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
import java.util.ArrayList;
import java.util.List;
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
 * 데이터 설계 조회 — 종류 넷(테이블 · 컬럼 · 테이블 관계 · 무결성 규칙)을 일괄 쓰기로 싣고, 테이블 목록(찾기 · 거르기 · 쪽 · 계산한 수) · 테이블 하나의
 * 본문 · ERD(주제 영역과 이웃) · 무결성 규칙(종류 · 강제 위치 · 빠진 것)을 읽는다. 응답은 계약과 대조하고, 다른 조직 · 휴지통 · 받지 않는 값을 본다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DataDesignIntegrationTests {

  private static final String TABLES = "/api/v1/projects/{project_id}/data-design/tables";
  private static final String DETAIL = "/api/v1/records/{record_id}/table-detail";
  private static final String ERD = "/api/v1/projects/{project_id}/data-design/erd";
  private static final String RULES = "/api/v1/projects/{project_id}/data-design/integrity-rules";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private String project;

  private final UUID org = Ids.next();
  private final UUID account = Ids.next();
  private final UUID record = Ids.next();
  private final UUID version = Ids.next();

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "설계 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"설계 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private static String table(UUID id, String name, String type, String subject, String extra) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"테이블","title":"%s","description":"%s의 정의",
     "field_values":{"tbl.lname":"%s","tbl.type":"%s","tbl.view":"둘 다","tbl.subject":"%s"%s}}
    """
        .formatted(id, id, name, name, name, type, subject, extra);
  }

  private static String column(UUID table, int order, String name, boolean pii) {
    UUID id = Ids.next();
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"컬럼","title":"%s",
     "field_values":{"col.table":"%s","col.order":%d,"col.lname":"%s","col.ldomain":"식별자",
      "col.notnull":true,"col.pii":%s,"col.enc":false,"col.view":"둘 다"}}
    """
        .formatted(id, id, name, table, order, name, pii);
  }

  private static String relation(UUID parent, UUID child, String card, boolean ident) {
    UUID id = Ids.next();
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"테이블 관계","title":"관계",
     "field_values":{"trl.parent":"%s","trl.child":"%s","trl.card":"%s","trl.optional":false,
      "trl.ident":%s,"trl.on_delete":"막음","trl.deferrable":"지연 불가"}}
    """
        .formatted(id, id, parent, child, card, ident);
  }

  private static String rule(String text, String kind, String where) {
    UUID id = Ids.next();
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"무결성 규칙","title":"%s",
     "field_values":{"itr.text":"%s","itr.kind":"%s","itr.where":"%s"}}
    """
        .formatted(id, id, text, text, kind, where);
  }

  private void batch(List<String> items) throws Exception {
    var result =
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/records:batch",
                    "{\"mode\":\"전부 아니면 없음\",\"items\":[%s]}".formatted(String.join(",", items)),
                    admin))
            .andReturn()
            .getResponse();
    assertThat(result.getStatus())
        .as(result.getContentAsString(java.nio.charset.StandardCharsets.UTF_8))
        .isEqualTo(201);
  }

  /** 테이블 넷(주제 영역 둘) · 컬럼 다섯 · 관계 셋(영역을 건너는 것 하나) · 규칙 넷을 싣는다 */
  private void load() throws Exception {
    List<String> items = new ArrayList<>();
    items.add(table(org, "조직", "기본", "그룹·계정", ""));
    items.add(table(account, "계정", "기본", "그룹·계정", ""));
    items.add(table(record, "기록", "이력", "설계 기록", ""));
    items.add(table(version, "기록 버전", "이력", "설계 기록", ",\"tbl.super\":\"%s\"".formatted(record)));
    items.add(column(org, 1, "조직 ID", false));
    items.add(column(org, 2, "조직 이름", false));
    items.add(column(account, 2, "메일", true));
    items.add(column(account, 1, "계정 ID", false));
    items.add(column(record, 1, "기록 ID", false));
    items.add(relation(org, account, "1:N", false));
    items.add(relation(record, version, "1:N", true));
    items.add(relation(org, record, "1:N", false));
    items.add(rule("한 계정은 한 조직에만 속한다", "참조", "DB 제약"));
    items.add(rule("승인본은 고치지 않는다", "사용자 정의", "서비스"));
    items.add(rule("번호는 접두와 자리 수를 따른다", "도메인", "없음"));
    items.add(rule("기록 번호는 프로젝트 안에서 유일하다", "개체", "DB 제약 + 서비스"));
    batch(items);
  }

  private JsonNode read(String path, String... params) throws Exception {
    var request = get(path).cookie(admin);
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return flows.body(mvc.perform(request).andExpect(status().isOk()));
  }

  private String tables() {
    return "/api/v1/projects/" + project + "/data-design/tables";
  }

  @Test
  void 테이블_목록은_번호_순으로_계산한_수와_빠진_것을_함께_낸다() throws Exception {
    load();
    mvc.perform(get(tables()).cookie(admin)).andExpect(responseSchema(TABLES));
    JsonNode page = read(tables());
    assertThat(page.path("total").asInt()).isEqualTo(4);
    assertThat(page.path("items").get(0).path("no").asString()).isEqualTo("TBL-0001");
    JsonNode first = page.path("items").get(0);
    assertThat(first.path("title").asString()).isEqualTo("조직");
    assertThat(first.path("state").asString()).isEqualTo("초안");
    assertThat(first.path("column_count").asInt()).isEqualTo(2);
    assertThat(first.path("req_count").asInt()).isZero();
    assertThat(first.path("description").asString()).isEqualTo("조직의 정의");
    assertThat(page.path("gaps").path("물리 이름 미정").asInt()).isEqualTo(4);
    assertThat(page.path("gaps").path("관련 요구 없는 테이블").asInt()).isEqualTo(4);
    assertThat(page.path("gaps").path("개인정보인데 암호화하지 않은 컬럼").asInt()).isEqualTo(1);

    // 주제 영역 · 찾기 · 쪽
    assertThat(read(tables(), "subject", "설계 기록").path("total").asInt()).isEqualTo(2);
    assertThat(read(tables(), "q", "버전").path("total").asInt()).isEqualTo(1);
    JsonNode second = read(tables(), "size", "25", "page", "2");
    assertThat(second.path("items")).isEmpty();
    assertThat(second.path("total").asInt()).isEqualTo(4);
    assertThat(read(tables(), "sort", "-no").path("items").get(0).path("no").asString())
        .isEqualTo("TBL-0004");

    // 받지 않는 값은 거른 것처럼 보이지 않게 거부한다
    for (String[] bad :
        new String[][] {
          {"size", "30"}, {"state", "승인 대기"}, {"sort", "rows"}, {"view", "개념"}, {"page", "0"}
        }) {
      mvc.perform(get(tables()).cookie(admin).param(bad[0], bad[1]))
          .andExpect(status().isUnprocessableContent());
    }
  }

  @Test
  void 테이블_하나의_본문은_컬럼_순서대로와_닿는_관계와_칸_역조회를_낸다() throws Exception {
    load();
    String path = "/api/v1/records/" + account + "/table-detail";
    mvc.perform(get(path).cookie(admin)).andExpect(responseSchema(DETAIL));
    JsonNode detail = read(path);
    assertThat(detail.path("table").path("title").asString()).isEqualTo("계정");
    assertThat(detail.path("columns")).hasSize(2);
    assertThat(detail.path("columns").get(0).path("field_values").path("col.lname").asString())
        .isEqualTo("계정 ID");
    assertThat(detail.path("relations")).hasSize(1);
    assertThat(detail.path("constraints")).isEmpty();

    // 무결성 규칙이 컬럼을 가리키면 칸 역조회에 나온다
    String ruleId = read(rulesPath()).path("items").get(0).path("id").asString();
    String columnId = detail.path("columns").get(1).path("id").asString();
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"관련\"}"
                    .formatted(ruleId, columnId),
                admin))
        .andExpect(status().isCreated());
    JsonNode again = read(path);
    assertThat(again.path("column_referrers")).hasSize(1);
    assertThat(again.path("column_referrers").get(0).path("from_kind").asString())
        .isEqualTo("무결성 규칙");
    mvc.perform(get(path).cookie(admin)).andExpect(responseSchema(DETAIL));

    // 테이블이 아닌 기록 · 없는 기록은 없는 것으로 답한다
    mvc.perform(get("/api/v1/records/" + ruleId + "/table-detail").cookie(admin))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + UUID.randomUUID() + "/table-detail").cookie(admin))
        .andExpect(status().isNotFound());
  }

  @Test
  void ERD는_컬럼_없이도_받고_주제_영역을_고르면_그_영역과_이웃만_낸다() throws Exception {
    load();
    String erd = "/api/v1/projects/" + project + "/data-design/erd";
    mvc.perform(get(erd).cookie(admin).param("columns", "없음")).andExpect(responseSchema(ERD));
    JsonNode map = read(erd, "columns", "없음");
    assertThat(map.path("tables")).hasSize(4);
    assertThat(map.path("relations")).hasSize(3);
    assertThat(map.path("columns")).isEmpty();
    assertThat(read(erd, "columns", "모두").path("columns")).hasSize(5);

    JsonNode area = read(erd, "subject", "그룹·계정", "columns", "모두");
    // 그 영역의 테이블 둘 + 관계로 이어진 이웃 「기록」, 관계는 그 영역에 닿는 둘
    assertThat(area.path("tables")).hasSize(3);
    assertThat(area.path("relations")).hasSize(2);
    assertThat(area.path("columns")).hasSize(5);
    assertThat(read(erd, "subject", "없는 영역").path("tables")).isEmpty();
    mvc.perform(get(erd).cookie(admin).param("columns", "일부"))
        .andExpect(status().isUnprocessableContent());
  }

  private static String raw(UUID id, String kind, String title, String values) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"%s","title":"%s","field_values":{%s}}
    """
        .formatted(id, id, kind, title, values);
  }

  private static String erdColumn(UUID id, UUID table, int order, String name, String extra) {
    return raw(
        id,
        "컬럼",
        name,
        """
        "col.table":"%s","col.order":%d,"col.lname":"%s","col.ldomain":"식별자","col.notnull":true,
        "col.pii":false,"col.enc":false%s\
        """
            .formatted(table, order, name, extra));
  }

  @Test
  void ERD의_키_단계는_기본_키_먼저_PK와_FK를_내고_컬럼마다_키_역할을_싣는다() throws Exception {
    UUID customer = Ids.next();
    UUID order = Ids.next();
    UUID draft = Ids.next();
    UUID customerId = Ids.next();
    UUID memo = Ids.next();
    UUID orderNo = Ids.next();
    UUID orderCustomer = Ids.next();
    UUID physicalOnly = Ids.next();
    batch(
        List.of(
            raw(
                customer,
                "테이블",
                "고객",
                "\"tbl.lname\":\"고객\",\"tbl.type\":\"기본\",\"tbl.view\":\"둘 다\",\"tbl.subject\":\"고객\""),
            raw(
                order,
                "테이블",
                "주문",
                "\"tbl.lname\":\"주문\",\"tbl.type\":\"기본\",\"tbl.view\":\"둘 다\",\"tbl.subject\":\"주문\""),
            raw(
                draft,
                "테이블",
                "임시 주문",
                "\"tbl.lname\":\"임시 주문\",\"tbl.type\":\"기본\",\"tbl.view\":\"논리만\",\"tbl.subject\":\"주문\"")));
    batch(
        List.of(
            erdColumn(customerId, customer, 1, "고객 ID", ",\"col.view\":\"둘 다\""),
            erdColumn(memo, order, 1, "메모", ",\"col.view\":\"둘 다\""),
            erdColumn(orderNo, order, 2, "주문 번호", ",\"col.view\":\"둘 다\""),
            erdColumn(
                orderCustomer,
                order,
                3,
                "고객 키",
                ",\"col.view\":\"둘 다\",\"col.fk\":\"%s\"".formatted(customerId)),
            erdColumn(physicalOnly, order, 4, "갱신 표시", ",\"col.view\":\"물리만\"")));
    batch(
        List.of(
            relation(customer, order, "1:N", true),
            raw(
                Ids.next(),
                "테이블 제약",
                "pk_order",
                """
                "tcn.table":"%s","tcn.kind":"기본 키","tcn.pname":"pk_order",
                "tcnc_lines":[{"tcc.col":"%s"},{"tcc.col":"%s"}]\
                """
                    .formatted(order, orderNo, orderCustomer)),
            raw(
                Ids.next(),
                "테이블 제약",
                "pk_customer",
                """
                "tcn.table":"%s","tcn.kind":"기본 키","tcn.pname":"pk_customer",
                "tcnc_lines":[{"tcc.col":"%s"}]\
                """
                    .formatted(customer, customerId))));
    String erd = "/api/v1/projects/" + project + "/data-design/erd";
    mvc.perform(get(erd).cookie(admin).param("subject", "주문")).andExpect(responseSchema(ERD));

    // 키 = 기본 키 ∪ 외래 키 — 주문은 기본 키의 컬럼 순서(주문 번호 → 고객 키), 메모는 빠진다
    JsonNode keys = read(erd, "subject", "주문", "columns", "키", "view", "둘다");
    List<String> roles = new ArrayList<>();
    for (JsonNode column : keys.path("columns")) {
      roles.add(
          column.path("field_values").path("col.lname").asString()
              + ":"
              + column.path("key_role").asString());
    }
    assertThat(roles)
        .containsExactlyInAnyOrder("고객 ID:PK", "주문 번호:PK", "고객 키:PK+FK")
        .containsSubsequence("주문 번호:PK", "고객 키:PK+FK");
    assertThat(keys.has("layout")).isFalse();

    // 모든 컬럼 — 키가 아닌 컬럼은 키 역할이 빠지고, 컬럼 순서대로
    JsonNode all = read(erd, "subject", "주문", "columns", "모두");
    List<String> plain = new ArrayList<>();
    for (JsonNode column : all.path("columns")) {
      if (!column.has("key_role")) {
        plain.add(column.path("id").asString());
      }
    }
    assertThat(plain).containsExactlyInAnyOrder(memo.toString(), physicalOnly.toString());
    assertThat(all.path("tables")).hasSize(3);
    assertThat(all.path("columns")).hasSize(5);

    // 보기 — 논리 모델은 「물리만」을, 물리 모델은 「논리만」을 뺀다
    JsonNode logical = read(erd, "subject", "주문", "columns", "모두", "view", "논리");
    assertThat(logical.path("tables")).hasSize(3);
    assertThat(logical.path("columns")).hasSize(4);
    JsonNode physical = read(erd, "subject", "주문", "columns", "모두", "view", "물리");
    assertThat(physical.path("tables")).hasSize(2);
    assertThat(physical.path("columns")).hasSize(5);
    mvc.perform(get(erd).cookie(admin).param("view", "개념"))
        .andExpect(status().isUnprocessableContent());
  }

  private static String tableOf(UUID id, String name) {
    return raw(
        id,
        "테이블",
        name,
        "\"tbl.lname\":\"%s\",\"tbl.type\":\"기본\",\"tbl.view\":\"둘 다\",\"tbl.subject\":\"짝\""
            .formatted(name));
  }

  private static String relationOf(UUID id, UUID parent, UUID child) {
    return raw(
        id,
        "테이블 관계",
        "관계",
        """
        "trl.parent":"%s","trl.child":"%s","trl.card":"1:N","trl.optional":false,
        "trl.ident":false,"trl.on_delete":"막음","trl.deferrable":"지연 불가"\
        """
            .formatted(parent, child));
  }

  @Test
  void ERD의_관계는_적힌_컬럼_짝을_먼저_없으면_참조_컬럼에서_계산하고_둘_다_없으면_빈_목록() throws Exception {
    UUID parent = Ids.next();
    UUID computed = Ids.next();
    UUID stored = Ids.next();
    UUID none = Ids.next();
    UUID parentKey = Ids.next();
    UUID computedRef = Ids.next();
    UUID storedRef = Ids.next();
    UUID storedOther = Ids.next();
    UUID toComputed = Ids.next();
    UUID toStored = Ids.next();
    UUID toNone = Ids.next();
    batch(
        List.of(
            tableOf(parent, "부모"),
            tableOf(computed, "계산 자식"),
            tableOf(stored, "적힌 자식"),
            tableOf(none, "짝 없는 자식")));
    batch(
        List.of(
            erdColumn(parentKey, parent, 1, "부모 ID", ",\"col.view\":\"둘 다\""),
            erdColumn(
                computedRef,
                computed,
                1,
                "부모 키",
                ",\"col.view\":\"둘 다\",\"col.fk\":\"%s\"".formatted(parentKey)),
            erdColumn(
                storedRef,
                stored,
                1,
                "부모 키",
                ",\"col.view\":\"둘 다\",\"col.fk\":\"%s\"".formatted(parentKey)),
            erdColumn(storedOther, stored, 2, "다른 칸", ",\"col.view\":\"둘 다\"")));
    batch(
        List.of(
            relationOf(toComputed, parent, computed),
            relationOf(toStored, parent, stored),
            relationOf(toNone, parent, none)));
    // 관계에 적힌 짝(쓰는 길은 아직 없어 시험 자료로 넣는다) — 참조 컬럼과 다른 컬럼을 짝으로 적어 계산과 갈린다
    Seeds.run(
        postgres,
        """
        insert into mlaa.table_relation_column (rec_id, ver, sort_order, org_id, child_id, parent_id)
        select r.id, 1, 0, r.org_id, '%s', '%s' from mlaa.record r where r.id = '%s';
        """
            .formatted(storedOther, parentKey, toStored));

    String erd = "/api/v1/projects/" + project + "/data-design/erd";
    mvc.perform(get(erd).cookie(admin).param("subject", "짝")).andExpect(responseSchema(ERD));
    JsonNode relations = read(erd, "subject", "짝", "columns", "없음").path("relations");
    assertThat(relations).hasSize(3);
    for (JsonNode relation : relations) {
      String id = relation.path("id").asString();
      JsonNode pairs = relation.path("column_pairs");
      if (id.equals(toStored.toString())) {
        assertThat(relation.path("pair_source").asString()).isEqualTo("기록");
        assertThat(pairs).hasSize(1);
        assertThat(pairs.get(0).path("child_column").asString()).isEqualTo(storedOther.toString());
        assertThat(pairs.get(0).path("parent_column").asString()).isEqualTo(parentKey.toString());
      } else if (id.equals(toComputed.toString())) {
        assertThat(relation.path("pair_source").asString()).isEqualTo("계산");
        assertThat(pairs).hasSize(1);
        assertThat(pairs.get(0).path("order").asInt()).isZero();
        assertThat(pairs.get(0).path("child_column").asString()).isEqualTo(computedRef.toString());
        assertThat(pairs.get(0).path("parent_column").asString()).isEqualTo(parentKey.toString());
      } else {
        assertThat(id).isEqualTo(toNone.toString());
        assertThat(pairs.isArray()).isTrue();
        assertThat(pairs).isEmpty();
        assertThat(relation.has("pair_source")).isFalse();
      }
    }
  }

  private String rulesPath() {
    return "/api/v1/projects/" + project + "/data-design/integrity-rules";
  }

  @Test
  void 무결성_규칙은_종류와_강제_위치로_거르고_DB_밖에서만_지키는_것을_센다() throws Exception {
    load();
    mvc.perform(get(rulesPath()).cookie(admin)).andExpect(responseSchema(RULES));
    JsonNode all = read(rulesPath());
    assertThat(all.path("total").asInt()).isEqualTo(4);
    assertThat(all.path("gaps").path("강제 위치 없음").asInt()).isEqualTo(1);
    assertThat(all.path("gaps").path("DB 밖에서만 지킴").asInt()).isEqualTo(1);
    assertThat(read(rulesPath(), "kind", "도메인").path("total").asInt()).isEqualTo(1);
    assertThat(read(rulesPath(), "where", "DB 제약 + 서비스").path("total").asInt()).isEqualTo(1);
    assertThat(read(rulesPath(), "where", "DB 밖에서만 지킴").path("total").asInt()).isEqualTo(1);
    assertThat(read(rulesPath(), "only", "강제 위치 없음").path("total").asInt()).isEqualTo(1);
    assertThat(read(rulesPath(), "q", "유일").path("total").asInt()).isEqualTo(1);
    mvc.perform(get(rulesPath()).cookie(admin).param("kind", "물리"))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 테이블_정의서_문서는_테이블_목록과_주제_영역마다_컬럼_정의_절을_낸다() throws Exception {
    load();
    String path = "/api/v1/projects/" + project + "/documents/테이블 정의서";
    mvc.perform(get(path).cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/documents/{form}"));
    JsonNode document = read(path);
    assertThat(document.path("review_copy").asBoolean()).isTrue();
    assertThat(document.path("summary").path("테이블 수").asInt()).isEqualTo(4);
    assertThat(document.path("summary").path("컬럼 수").asInt()).isEqualTo(5);
    JsonNode sections = document.path("sections");
    // 테이블 목록 · 주제 영역 둘의 컬럼 정의 · 관계(키와 제약 · 색인은 기록이 없어 절이 없다)
    assertThat(sections).hasSize(4);
    assertThat(sections.get(0).path("title").asString()).isEqualTo("테이블 목록 (4)");
    assertThat(sections.get(3).path("title").asString()).isEqualTo("관계 (3)");
    assertThat(sections.get(1).path("title").asString()).isEqualTo("그룹·계정 — 컬럼 정의 (4)");
    // 컬럼 줄은 테이블 번호 · 컬럼 순서의 차례 — 계정(TBL-0002)의 순서 1이 순서 2보다 앞
    JsonNode rows = sections.get(1).path("rows");
    assertThat(rows.get(2).path("cells").path("name").asString()).isEqualTo("계정 ID");
    assertThat(rows.get(0).path("cells").path("pname").asString()).isEmpty();
    assertThat(rows.get(0).path("empty_reasons").path("pname").asString()).isEqualTo("미정");
    // 절 하나를 다시 읽는다 — 없는 절은 없는 것으로
    JsonNode again = read(path, "section", "area-2");
    assertThat(again.path("sections")).hasSize(1);
    assertThat(again.path("sections").get(0).path("rows")).hasSize(1);
    mvc.perform(get(path).cookie(admin).param("section", "area-9"))
        .andExpect(status().isNotFound());
  }

  private static String keyColumn(UUID id, UUID table, int order, String name, String extra) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"컬럼","title":"%s","description":"%s 설명",
     "field_values":{"col.table":"%s","col.order":%d,"col.lname":"%s","col.ldomain":"식별자",
      "col.ptype":"uuid","col.notnull":true,"col.pii":false,"col.enc":false,"col.view":"둘 다"%s}}
    """
        .formatted(id, id, name, name, table, order, name, extra);
  }

  private static String lineRecord(String kind, String title, String values) {
    UUID id = Ids.next();
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"%s","title":"%s","field_values":%s}
    """
        .formatted(id, id, kind, title, values);
  }

  @Test
  void 테이블_정의서는_컬럼의_타입_키_참조와_키와_제약_색인_관계_절을_낸다() throws Exception {
    load();
    UUID orgId = Ids.next();
    UUID orgName = Ids.next();
    UUID accountId = Ids.next();
    UUID accountOrg = Ids.next();
    UUID accountNo = Ids.next();
    List<String> items = new ArrayList<>();
    items.add(keyColumn(orgId, org, 3, "조직 키", ",\"col.pname\":\"org_id\""));
    items.add(keyColumn(orgName, org, 4, "조직 코드", ",\"col.default\":\"'NONE'\""));
    items.add(keyColumn(accountId, account, 3, "계정 키", ""));
    items.add(keyColumn(accountOrg, account, 4, "소속 조직", ",\"col.fk\":\"%s\"".formatted(orgId)));
    items.add(keyColumn(accountNo, account, 5, "계정 번호", ""));
    items.add(
        lineRecord(
            "테이블 제약",
            "계정 기본 키",
            "{\"tcn.table\":\"%s\",\"tcn.kind\":\"기본 키\",\"tcn.pname\":\"pk_account\",\"tcnc_lines\":[{\"tcc.col\":\"%s\"},{\"tcc.col\":\"%s\"}]}"
                .formatted(account, accountId, accountNo)));
    items.add(
        lineRecord(
            "테이블 제약",
            "조직 코드 유일",
            "{\"tcn.table\":\"%s\",\"tcn.kind\":\"유일 키\",\"tcnc_lines\":[{\"tcc.col\":\"%s\"}]}"
                .formatted(org, orgName)));
    items.add(
        lineRecord(
            "색인",
            "ix_account__org",
            "{\"idx.table\":\"%s\",\"idx.unique\":false,\"idx.purpose\":\"외래 키 지원\",\"idxc_lines\":[{\"idc.col\":\"%s\"},{\"idc.col\":\"%s\"}]}"
                .formatted(account, accountOrg, accountId)));
    batch(items);

    String path = "/api/v1/projects/" + project + "/documents/테이블 정의서";
    mvc.perform(get(path).cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/documents/{form}"));
    JsonNode document = read(path);
    assertThat(document.path("summary").path("키와 제약 수").asInt()).isEqualTo(2);
    assertThat(document.path("summary").path("색인 수").asInt()).isEqualTo(1);
    assertThat(document.path("summary").path("관계 수").asInt()).isEqualTo(3);
    JsonNode sections = document.path("sections");
    // 테이블 목록 · 영역 둘 · 키와 제약 · 색인 · 관계
    assertThat(sections).hasSize(6);
    JsonNode area = sections.get(1);
    List<String> titles = new ArrayList<>();
    area.path("columns").forEach(column -> titles.add(column.path("title").asString()));
    assertThat(titles).contains("데이터 타입", "기본값", "PK", "FK(참조 테이블 · 컬럼)", "유일(AK)", "설명");
    // 그룹·계정 영역: 조직(TBL-0001) 컬럼 넷 → 계정(TBL-0002) 컬럼 다섯, 컬럼 순서대로
    JsonNode rows = area.path("rows");
    assertThat(rows).hasSize(9);
    JsonNode orgKey = rows.get(2).path("cells");
    assertThat(orgKey.path("name").asString()).isEqualTo("조직 키");
    assertThat(orgKey.path("pname").asString()).isEqualTo("org_id");
    assertThat(orgKey.path("ptype").asString()).isEqualTo("uuid");
    assertThat(orgKey.path("pk").asString()).isEqualTo("—");
    assertThat(rows.get(2).path("empty_reasons").has("pk")).isFalse();
    // 키가 아닌 칸은 「—」 — 문서 화면이 빈 칸을 「미정」으로 그리지 않게
    assertThat(orgKey.path("fk").asString()).isEqualTo("—");
    assertThat(orgKey.path("ak").asString()).isEqualTo("—");
    assertThat(rows.get(3).path("cells").path("ak").asString()).isEqualTo("AK");
    assertThat(rows.get(3).path("cells").path("default").asString()).isEqualTo("'NONE'");
    assertThat(rows.get(3).path("cells").path("description").asString()).isEqualTo("조직 코드 설명");
    JsonNode accountKey = rows.get(6).path("cells");
    assertThat(accountKey.path("name").asString()).isEqualTo("계정 키");
    assertThat(accountKey.path("pk").asString()).isEqualTo("PK 1");
    assertThat(rows.get(8).path("cells").path("pk").asString()).isEqualTo("PK 2");
    JsonNode foreign = rows.get(7);
    assertThat(foreign.path("cells").path("fk").asString()).isEqualTo("TBL-0001 조직 · 조직 키");
    assertThat(foreign.path("sources").path("fk")).hasSize(2);
    assertThat(rows.get(0).path("empty_reasons").path("ptype").asString()).isEqualTo("미정");
    // 「미정」은 정하지 않은 설계 값에만 — 해당 없음 · 빈 선택 칸은 「—」, 두지 않기로 한 기본값 · 허용 범위는 「없음」
    assertThat(orgKey.path("len").asString()).isEqualTo("—");
    assertThat(orgKey.path("default").asString()).isEqualTo("없음");
    assertThat(orgKey.path("range").asString()).isEqualTo("없음");
    assertThat(rows.get(2).path("empty_reasons").size()).isZero();
    assertThat(rows.get(0).path("empty_reasons").path("len").asString()).isEqualTo("미정");

    JsonNode keys = sections.get(3);
    assertThat(keys.path("id").asString()).isEqualTo("keys");
    assertThat(keys.path("title").asString()).isEqualTo("키와 제약 (2)");
    // 테이블 번호 차례 — 조직의 유일 키가 계정의 기본 키보다 앞
    assertThat(keys.path("rows").get(0).path("cells").path("kind").asString()).isEqualTo("유일 키");
    assertThat(keys.path("rows").get(0).path("cells").path("name").asString())
        .isEqualTo("조직 코드 유일");
    JsonNode primary = keys.path("rows").get(1).path("cells");
    assertThat(primary.path("name").asString()).isEqualTo("pk_account");
    assertThat(primary.path("columns").asString()).isEqualTo("계정 키, 계정 번호");
    assertThat(primary.path("table").asString()).isEqualTo("TBL-0002 계정");
    assertThat(primary.path("expr").asString()).isEqualTo("—");
    assertThat(primary.path("description").asString()).isEqualTo("—");

    JsonNode indexes = sections.get(4);
    assertThat(indexes.path("id").asString()).isEqualTo("indexes");
    JsonNode index = indexes.path("rows").get(0).path("cells");
    assertThat(index.path("columns").asString()).isEqualTo("소속 조직, 계정 키");
    assertThat(index.path("unique").asString()).isEqualTo("아니오");
    assertThat(index.path("purpose").asString()).isEqualTo("외래 키 지원");

    JsonNode relations = sections.get(5);
    assertThat(relations.path("id").asString()).isEqualTo("relations");
    JsonNode first = relations.path("rows").get(0);
    assertThat(first.path("cells").path("parent").asString()).isEqualTo("TBL-0001 조직");
    assertThat(first.path("cells").path("child").asString()).isEqualTo("TBL-0002 계정");
    // 관계의 FK 컬럼은 자식(계정)의 컬럼 가운데 부모(조직)의 컬럼을 가리키는 것
    assertThat(first.path("cells").path("fk").asString()).isEqualTo("소속 조직");
    assertThat(first.path("cells").path("optional").asString()).isEqualTo("필수");
    assertThat(first.path("cells").path("on_delete").asString()).isEqualTo("막음");
    // 가리키는 컬럼이 없는 관계는 비우고 까닭을 단다
    JsonNode other = relations.path("rows").get(1);
    assertThat(other.path("cells").path("fk").asString()).isEmpty();
    assertThat(other.path("empty_reasons").path("fk").asString()).isEqualTo("미정");

    // 절 하나를 다시 읽는다 — 키와 제약 절만
    JsonNode again = read(path, "section", "keys");
    assertThat(again.path("sections")).hasSize(1);
    assertThat(again.path("sections").get(0).path("rows")).hasSize(2);
    // 한 쪽에 다 들어가면 다음 쪽 열쇠가 없다
    JsonNode next = again.path("sections").get(0).path("next_cursor");
    assertThat(next.isMissingNode() || next.isNull()).isTrue();
    mvc.perform(get(path).cookie(admin).param("section", "keys").param("cursor", "-1"))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 볼_수_없는_프로젝트는_없는_것으로_답하고_휴지통의_테이블은_빠진다() throws Exception {
    load();
    Cookie stranger = flows.ownerSession("other@example.test", "다른 조직");
    for (String path :
        List.of(
            tables(),
            rulesPath(),
            "/api/v1/projects/" + project + "/data-design/erd",
            "/api/v1/records/" + org + "/table-detail")) {
      mvc.perform(get(path).cookie(stranger))
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"));
    }
    // 조직 안에서도 프로젝트를 볼 권한이 없으면 없는 것으로 답한다
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get(tables()).cookie(member)).andExpect(status().isNotFound());

    mvc.perform(
            flows.write("/api/v1/records/" + version + "/delete", "{\"base_version\":1}", admin))
        .andExpect(status().isOk());
    assertThat(read(tables()).path("total").asInt()).isEqualTo(3);
    mvc.perform(get("/api/v1/records/" + version + "/table-detail").cookie(admin))
        .andExpect(status().isNotFound());
  }
}
