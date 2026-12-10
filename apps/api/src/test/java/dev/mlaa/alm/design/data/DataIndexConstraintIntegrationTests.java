package dev.mlaa.alm.design.data;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.Ids;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 색인 · 테이블 제약 — 만들기 · 고치기 · 휴지통 · 복원과 테이블 본문에 싣기, 컬럼 줄이 차례대로 저장되는지, 거부 사례(다른 테이블의 컬럼 · 컬럼 없음 · 기본 키
 * 둘 · 이름 겹침 · 식의 있고 없음 · 다른 조직의 테이블)를 본다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DataIndexConstraintIntegrationTests {

  private static final String DETAIL = "/api/v1/records/{record_id}/table-detail";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private String project;

  private final UUID table = Ids.next();
  private final UUID other = Ids.next();
  private final UUID first = Ids.next();
  private final UUID second = Ids.next();
  private final UUID foreign = Ids.next();

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "색인 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project = project(admin);
    create(table, "테이블", "주문", tableValues("주문"));
    create(other, "테이블", "고객", tableValues("고객"));
    create(first, "컬럼", "주문 ID", columnValues(table, 1, "주문 ID"));
    create(second, "컬럼", "주문 일시", columnValues(table, 2, "주문 일시"));
    create(foreign, "컬럼", "고객 ID", columnValues(other, 1, "고객 ID"));
  }

  private String project(Cookie who) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"색인 프로젝트\"}", who))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private static String tableValues(String name) {
    return "{\"tbl.lname\":\"%s\",\"tbl.type\":\"기본\",\"tbl.view\":\"둘 다\"}".formatted(name);
  }

  private static String columnValues(UUID of, int order, String name) {
    return ("{\"col.table\":\"%s\",\"col.order\":%d,\"col.lname\":\"%s\",\"col.notnull\":true,"
            + "\"col.pii\":false,\"col.enc\":false,\"col.view\":\"둘 다\"}")
        .formatted(of, order, name);
  }

  private static String lines(String array, String field, UUID... columns) {
    StringBuilder items = new StringBuilder();
    for (UUID column : columns) {
      if (!items.isEmpty()) {
        items.append(',');
      }
      items.append("{\"%s\":\"%s\"}".formatted(field, column));
    }
    return "\"%s\":[%s]".formatted(array, items);
  }

  private String index(UUID... columns) {
    return "{\"idx.table\":\"%s\",\"idx.unique\":false,\"idx.purpose\":\"조회 성능\",%s}"
        .formatted(table, lines("idxc_lines", "idc.col", columns));
  }

  private String constraint(String kind, String name, String expression, UUID... columns) {
    return "{\"tcn.table\":\"%s\",\"tcn.kind\":\"%s\",\"tcn.pname\":\"%s\"%s,%s}"
        .formatted(
            table,
            kind,
            name,
            expression == null ? "" : ",\"tcn.expr\":\"" + expression + "\"",
            lines("tcnc_lines", "tcc.col", columns));
  }

  private MockHttpServletResponse post(UUID id, String kind, String title, String values)
      throws Exception {
    return mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                "{\"id\":\"%s\",\"kind\":\"%s\",\"title\":\"%s\",\"field_values\":%s}"
                    .formatted(id, kind, title, values),
                admin))
        .andReturn()
        .getResponse();
  }

  private void create(UUID id, String kind, String title, String values) throws Exception {
    MockHttpServletResponse response = post(id, kind, title, values);
    assertThat(response.getStatus())
        .as(response.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(201);
  }

  private void refused(String kind, String title, String values, String reason) throws Exception {
    MockHttpServletResponse response = post(Ids.next(), kind, title, values);
    assertThat(response.getStatus())
        .as(response.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(422);
    assertThat(response.getContentAsString(StandardCharsets.UTF_8)).contains(reason);
  }

  private JsonNode detail() throws Exception {
    mvc.perform(get("/api/v1/records/" + table + "/table-detail").cookie(admin))
        .andExpect(responseSchema(DETAIL));
    return flows.body(
        mvc.perform(get("/api/v1/records/" + table + "/table-detail").cookie(admin))
            .andExpect(status().isOk()));
  }

  private static List<String> columnsOf(JsonNode item, String array, String field) {
    return item.path("field_values")
        .path(array)
        .valueStream()
        .map(line -> line.path(field).asString())
        .toList();
  }

  private MockHttpServletResponse move(UUID id, String path, int version) throws Exception {
    return mvc.perform(
            flows.write(
                "/api/v1/records/" + id + path, "{\"base_version\":" + version + "}", admin))
        .andReturn()
        .getResponse();
  }

  @Test
  void 색인과_제약은_테이블_본문에_컬럼_차례대로_실리고_고치면_차례가_바뀐다() throws Exception {
    UUID index = Ids.next();
    UUID primary = Ids.next();
    UUID check = Ids.next();
    create(index, "색인", "ix_order__time", index(second, first));
    create(check, "테이블 제약", "ck_order", constraint("CHECK", "ck_order", "id > 0"));
    create(primary, "테이블 제약", "pk_order", constraint("기본 키", "pk_order", null, first));
    JsonNode body = detail();
    assertThat(body.path("indexes").size()).isEqualTo(1);
    assertThat(body.path("indexes").get(0).path("no").asString()).isEqualTo("IDX-0001");
    assertThat(columnsOf(body.path("indexes").get(0), "idxc_lines", "idc.col"))
        .containsExactly(second.toString(), first.toString());
    // 기본 키가 CHECK보다 늦게 만들어졌어도 앞에 온다
    assertThat(body.path("constraints").get(0).path("title").asString()).isEqualTo("pk_order");
    assertThat(body.path("constraints").get(1).path("field_values").path("tcn.expr").asString())
        .isEqualTo("id > 0");

    var saved =
        mvc.perform(
                flows.put(
                    "/api/v1/records/" + index,
                    "{\"base_version\":1,\"title\":\"ix_order__time\",\"field_values\":%s}"
                        .formatted(index(first, second)),
                    admin))
            .andReturn()
            .getResponse();
    assertThat(saved.getStatus())
        .as(saved.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(200);
    assertThat(columnsOf(detail().path("indexes").get(0), "idxc_lines", "idc.col"))
        .containsExactly(first.toString(), second.toString());
  }

  @Test
  void 휴지통에_넣으면_본문에서_빠지고_복원하면_돌아온다() throws Exception {
    UUID primary = Ids.next();
    create(primary, "테이블 제약", "pk_order", constraint("기본 키", "pk_order", null, first));
    assertThat(move(primary, "/delete", 1).getStatus()).isEqualTo(200);
    assertThat(detail().path("constraints").size()).isZero();
    // 휴지통의 기본 키는 세지 않는다 — 새 기본 키를 둘 수 있고, 그러면 옛것의 복원이 막힌다
    UUID replacement = Ids.next();
    create(replacement, "테이블 제약", "pk_order2", constraint("기본 키", "pk_order2", null, second));
    MockHttpServletResponse blocked = move(primary, "/restore", 1);
    assertThat(blocked.getStatus()).isEqualTo(422);
    assertThat(blocked.getContentAsString(StandardCharsets.UTF_8)).contains("기본 키가 이미 있습니다");
    assertThat(move(replacement, "/delete", 1).getStatus()).isEqualTo(200);
    assertThat(move(primary, "/restore", 1).getStatus()).isEqualTo(200);
    assertThat(detail().path("constraints").size()).isEqualTo(1);
  }

  @Test
  void 규칙에_어긋나는_색인과_제약은_받지_않는다() throws Exception {
    refused("색인", "ix", index(foreign), "이 테이블의 컬럼이어야 합니다");
    refused("색인", "ix", index(), "컬럼을 하나 이상");
    refused("색인", "ix", index(first, first), "겹칩니다");
    refused("테이블 제약", "uq", constraint("유일 키", "uq", null), "컬럼을 하나 이상");
    refused("테이블 제약", "uq", constraint("유일 키", "uq", null, foreign), "이 테이블의 컬럼이어야 합니다");
    refused("테이블 제약", "uq", constraint("유일 키", "uq", "id > 0", first), "식은 CHECK에만");
    refused("테이블 제약", "ck", constraint("CHECK", "ck", null), "식을 적습니다");
    create(Ids.next(), "테이블 제약", "pk", constraint("기본 키", "pk", null, first));
    refused("테이블 제약", "pk2", constraint("기본 키", "pk2", null, second), "기본 키가 이미 있습니다");
    refused("테이블 제약", "pk", constraint("유일 키", "pk", null, second), "같은 이름");
  }

  @Test
  void 다른_조직의_테이블을_가리키면_받지_않는다() throws Exception {
    Cookie stranger = flows.ownerSession("other@example.test", "다른 조직");
    Cookie strangerAdmin =
        flows.workSession(stranger, "other-admin@example.test", Seeds.ORG_ADMIN_ROLE);
    String elsewhere = project(strangerAdmin);
    var response =
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + elsewhere + "/records",
                    "{\"id\":\"%s\",\"kind\":\"색인\",\"title\":\"ix\",\"field_values\":%s}"
                        .formatted(Ids.next(), index(first)),
                    strangerAdmin))
            .andReturn()
            .getResponse();
    assertThat(response.getStatus()).isEqualTo(422);
    assertThat(response.getContentAsString(StandardCharsets.UTF_8)).contains("테이블 기록이어야 합니다");
  }
}
