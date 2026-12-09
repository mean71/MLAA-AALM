package dev.mlaa.alm.design.data;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.service.KindRegistry;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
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
 * 데이터 설계 세 종류(테이블 · 컬럼 · 테이블 관계)의 값이 놓이는 자리 — 값은 머리 표(버전마다 한 줄)에만 있고 값 묶음에는 없으며, 읽은 응답의 값 묶음은 값 묶음에
 * 두던 때와 같은 모양이다. 고치면 머리 표에 새 버전의 줄이 생기고, 없는 기록을 가리키거나 받지 않는 값은 머리 표에 닿기 전에 거부한다. 값 묶음에 값이 든 옛 줄은 변경
 * 파일이 머리 표로 옮긴다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DataDesignHeadStoreIntegrationTests {

  private static final String MOVE_SCRIPT = "db/migration/V30__데이터_설계_값을_머리_표로.sql";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;
  @Autowired KindRegistry kinds;

  private PasskeyFlows flows;
  private Cookie admin;
  private ClientPlatform adminDevice;
  private String project;

  private final UUID order = Ids.next();
  private final UUID line = Ids.next();
  private final UUID orderId = Ids.next();
  private final UUID lineOrderId = Ids.next();
  private final UUID relation = Ids.next();

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "설계 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    adminDevice = flows.lastDevice();
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"설계 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
  }

  private static String item(UUID id, String kind, String title, String values) {
    return """
    {"op":"만들기","client_key":"%s","record_id":"%s","kind":"%s","title":"%s","field_values":%s}
    """
        .formatted(id, id, kind, title, values);
  }

  private String orderValues() {
    return """
    {"tbl.lname":"주문","tbl.pname":"sales_order","tbl.type":"기본","tbl.view":"둘 다",
     "tbl.subject":"판매","tbl.rows":1200,"tbl.schema":"sales"}
    """;
  }

  private String lineValues() {
    return """
    {"tbl.lname":"주문 줄","tbl.type":"연관","tbl.view":"논리만","tbl.super":"%s"}
    """
        .formatted(order);
  }

  private String orderIdValues() {
    return """
    {"col.table":"%s","col.order":1,"col.lname":"주문 ID","col.pname":"order_id",
     "col.ldomain":"식별자","col.ptype":"uuid","col.notnull":true,"col.pii":false,"col.enc":false,
     "col.view":"둘 다","col.purge_mode":"행 삭제","col.avg_len":16}
    """
        .formatted(order);
  }

  private String lineOrderIdValues() {
    return """
    {"col.table":"%s","col.order":0,"col.lname":"주문 ID","col.len":"36","col.notnull":true,
     "col.default":"없음","col.fk":"%s","col.range":"주문에 있는 ID","col.pii":true,"col.enc":true,
     "col.view":"물리만","col.purge_marker":"(파기)"}
    """
        .formatted(line, orderId);
  }

  private String relationValues() {
    return """
    {"trl.parent":"%s","trl.child":"%s","trl.card":"1:N","trl.optional":false,"trl.ident":true,
     "trl.on_delete":"막음","trl.db_on_delete":"연쇄 삭제","trl.deferrable":"지연 가능·기본 즉시"}
    """
        .formatted(order, line);
  }

  /** 테이블 둘 · 컬럼 둘 · 관계 하나를 일괄 쓰기로 싣는다 */
  private void load() throws Exception {
    List<String> items = new ArrayList<>();
    items.add(item(order, "테이블", "주문", orderValues()));
    items.add(item(line, "테이블", "주문 줄", lineValues()));
    items.add(item(orderId, "컬럼", "주문 ID", orderIdValues()));
    items.add(item(lineOrderId, "컬럼", "주문 ID(줄)", lineOrderIdValues()));
    items.add(item(relation, "테이블 관계", "주문 — 주문 줄", relationValues()));
    var result =
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/records:batch",
                    "{\"mode\":\"전부 아니면 없음\",\"items\":[%s]}".formatted(String.join(",", items)),
                    admin))
            .andReturn()
            .getResponse();
    assertThat(result.getStatus())
        .as(result.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(201);
  }

  private long count(String sql) throws SQLException {
    return Seeds.count(postgres, sql);
  }

  private String text(String sql) throws SQLException {
    try (Connection connection = DbAccounts.connectAsAdmin(postgres);
        Statement statement = connection.createStatement();
        ResultSet row = statement.executeQuery(sql)) {
      row.next();
      return row.getString(1);
    }
  }

  private JsonNode read(String path, String... params) throws Exception {
    var request = get(path).cookie(admin);
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return flows.body(mvc.perform(request).andExpect(status().isOk()));
  }

  private JsonNode values(UUID id) throws Exception {
    return read("/api/v1/records/" + id).path("field_values");
  }

  private JsonNode json(String text) throws Exception {
    return new tools.jackson.databind.ObjectMapper().readTree(text);
  }

  /** 다섯 기록이 읽히는 값 묶음 — 기록 ID 차례 */
  private List<JsonNode> allValues() throws Exception {
    List<JsonNode> all = new ArrayList<>();
    for (UUID id : List.of(order, line, orderId, lineOrderId, relation)) {
      all.add(values(id));
    }
    return all;
  }

  @Test
  void 세_종류는_칸_전부를_머리_표에_두고_무결성_규칙은_값_묶음에_둔다() {
    for (String[] kind :
        new String[][] {
          {"테이블", "data_table_version"},
          {"컬럼", "data_column_version"},
          {"테이블 관계", "table_relation_version"}
        }) {
      KindDefinition definition = kinds.find(kind[0]);
      assertThat(definition).isNotNull();
      KindDefinition.HeadStore store = definition.store();
      assertThat(store).isNotNull();
      assertThat(store.table()).isEqualTo(kind[1]);
      assertThat(store.columns().keySet())
          .containsExactlyElementsOf(
              definition.fields().stream().map(KindDefinition.Field::key).toList());
    }
    KindDefinition rule = kinds.find("무결성 규칙");
    assertThat(rule).isNotNull();
    assertThat(rule.store()).isNull();
  }

  @Test
  void 만들면_값은_머리_표에만_있고_읽은_값_묶음은_보낸_그대로다() throws Exception {
    load();

    // 버전마다 머리 표에 한 줄, 값 묶음은 비어 있다(세 종류 모두 칸 전부가 머리 표에 놓인다)
    assertThat(count("select count(*) from mlaa.data_table_version")).isEqualTo(2);
    assertThat(count("select count(*) from mlaa.data_column_version")).isEqualTo(2);
    assertThat(count("select count(*) from mlaa.table_relation_version")).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.record_version v join mlaa.record r on r.id = v.rec_id"
                    + " where r.kind in ('테이블', '컬럼', '테이블 관계') and v.field_values <> '{}'::jsonb"))
        .isZero();

    // 머리 표의 칸에 놓인 값
    assertThat(
            text(
                "select concat_ws('|', lname, pname, type, view, subject, rows, schema,"
                    + " coalesce(super_id::text, '-'), coalesce(store_id::text, '-'))"
                    + " from mlaa.data_table_version where rec_id = '"
                    + order
                    + "' and ver = 1"))
        .isEqualTo("주문|sales_order|기본|둘 다|판매|1200|sales|-|-");
    assertThat(
            text(
                "select concat_ws('|', table_id, sort_order, lname, len, is_not_null, default_value,"
                    + " fk_id, range, pii, enc, view, purge_marker, coalesce(pname, '-'),"
                    + " coalesce(avg_len::text, '-')) from mlaa.data_column_version where rec_id = '"
                    + lineOrderId
                    + "'"))
        .isEqualTo(line + "|0|주문 ID|36|t|없음|" + orderId + "|주문에 있는 ID|t|t|물리만|(파기)|-|-");
    assertThat(
            text(
                "select concat_ws('|', parent_id, child_id, card, optional, ident, on_delete,"
                    + " db_on_delete, defer_mode) from mlaa.table_relation_version where rec_id = '"
                    + relation
                    + "'"))
        .isEqualTo(order + "|" + line + "|1:N|f|t|막음|연쇄 삭제|지연 가능·기본 즉시");

    // 읽은 값 묶음은 보낸 것과 같다 — 상세 · 목록 · 데이터 설계 조회 모두
    assertThat(values(order)).isEqualTo(json(orderValues()));
    assertThat(values(line)).isEqualTo(json(lineValues()));
    assertThat(values(orderId)).isEqualTo(json(orderIdValues()));
    assertThat(values(lineOrderId)).isEqualTo(json(lineOrderIdValues()));
    assertThat(values(relation)).isEqualTo(json(relationValues()));
    JsonNode listed = read("/api/v1/projects/" + project + "/records", "kind", "컬럼");
    assertThat(listed.path("total").asInt()).isEqualTo(2);
    for (JsonNode one : listed.path("items")) {
      assertThat(one.path("field_values"))
          .isEqualTo(values(UUID.fromString(one.path("id").asString())));
    }
    JsonNode detail = read("/api/v1/records/" + line + "/table-detail");
    assertThat(detail.path("table").path("field_values")).isEqualTo(json(lineValues()));
    assertThat(detail.path("columns").get(0).path("field_values"))
        .isEqualTo(json(lineOrderIdValues()));
    assertThat(detail.path("relations").get(0).path("field_values"))
        .isEqualTo(json(relationValues()));

    // 값이 있던 차례도 값 묶음에 두던 때와 같다(짧은 키 먼저, 길이가 같으면 글자 순)
    List<String> keys = new ArrayList<>();
    values(order).propertyNames().forEach(keys::add);
    assertThat(keys)
        .containsExactly(
            "tbl.rows",
            "tbl.type",
            "tbl.view",
            "tbl.lname",
            "tbl.pname",
            "tbl.schema",
            "tbl.subject");

    // 칸이 가리키는 기록은 추적 링크로도 남는다(머리 표에 놓여도 같다)
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where from_id = '"
                    + lineOrderId
                    + "' and from_field in ('col.table', 'col.fk') and ended_at is null"))
        .isEqualTo(2);
  }

  @Test
  void 고치면_머리_표에_새_버전의_줄이_생기고_앞_버전의_줄은_그대로다() throws Exception {
    load();
    String changed =
        """
        {"tbl.lname":"주문","tbl.type":"기본","tbl.view":"둘 다","tbl.subject":"판매","tbl.rows":5000}
        """;
    mvc.perform(
            flows.put(
                "/api/v1/records/" + order,
                "{\"base_version\":1,\"title\":\"주문\",\"field_values\":%s}".formatted(changed),
                admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(2));

    assertThat(
            text(
                "select string_agg(ver || ':' || rows || ':' || coalesce(pname, '-'), ',' order by ver)"
                    + " from mlaa.data_table_version where rec_id = '"
                    + order
                    + "'"))
        .isEqualTo("1:1200:sales_order,2:5000:-");
    assertThat(
            count(
                "select count(*) from mlaa.record_version where rec_id = '"
                    + order
                    + "' and field_values = '{}'::jsonb"))
        .isEqualTo(2);
    // 지금 판과 앞 판을 따로 읽는다
    assertThat(values(order)).isEqualTo(json(changed));
    assertThat(read("/api/v1/records/" + order, "version", "1").path("field_values"))
        .isEqualTo(json(orderValues()));
    // 두 판 비교 — 머리 표의 칸도 값 묶음의 칸 이름으로 견준다
    JsonNode diff =
        read(
            "/api/v1/records/" + order + "/versions/compare",
            "from_version",
            "1",
            "to_version",
            "2");
    assertThat(diff.toString()).contains("tbl.rows").contains("tbl.pname").contains("tbl.schema");
    assertThat(diff.toString()).doesNotContain("tbl.lname");

    // 제목만 고치면 값은 앞 판의 머리 표 값에서 이어진다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + orderId, "{\"base_version\":1,\"title\":\"주문 번호\"}", admin))
        .andExpect(status().isOk());
    assertThat(values(orderId)).isEqualTo(json(orderIdValues()));
    assertThat(
            count(
                "select count(*) from mlaa.data_column_version where rec_id = '"
                    + orderId
                    + "' and ver = 2 and not pii and pname = 'order_id' and avg_len = 16"))
        .isEqualTo(1);

    // 일괄 쓰기의 고치기도 같은 길이다
    var result =
        mvc.perform(
                flows.write(
                    "/api/v1/projects/" + project + "/records:batch",
                    """
                    {"mode":"전부 아니면 없음","items":[{"op":"고치기","client_key":"r","record_id":"%s",
                     "base_version":1,"title":"주문 — 주문 줄","field_values":{"trl.parent":"%s",
                     "trl.child":"%s","trl.card":"1:1","trl.optional":true,"trl.ident":false,
                     "trl.deferrable":"지연 불가"}}]}
                    """
                        .formatted(relation, order, line),
                    admin))
            .andReturn()
            .getResponse();
    assertThat(result.getStatus())
        .as(result.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(201);
    assertThat(
            text(
                "select string_agg(concat_ws(':', ver, card, optional, coalesce(on_delete, '-')), ','"
                    + " order by ver) from mlaa.table_relation_version where rec_id = '"
                    + relation
                    + "'"))
        .isEqualTo("1:1:N:f:막음,2:1:1:t:-");
  }

  @Test
  void 없는_기록을_가리키거나_받지_않는_값이면_머리_표에_닿기_전에_거부한다() throws Exception {
    load();
    String create = "/api/v1/projects/" + project + "/records";
    String column =
        """
        {"kind":"컬럼","title":"떠도는 컬럼","field_values":{"col.table":"%s","col.order":%d,
         "col.lname":"떠도는 컬럼","col.notnull":false,"col.pii":false,"col.enc":false,"col.view":"%s"}}
        """;
    // 없는 테이블을 가리키는 컬럼
    mvc.perform(flows.write(create, column.formatted(UUID.randomUUID(), 1, "둘 다"), admin))
        .andExpect(status().isUnprocessableContent());
    // 테이블이 아닌 기록(컬럼)을 테이블로 가리키는 컬럼
    mvc.perform(flows.write(create, column.formatted(orderId, 1, "둘 다"), admin))
        .andExpect(status().isUnprocessableContent());
    // 0보다 작은 차례 · 정해진 값이 아닌 표시
    mvc.perform(flows.write(create, column.formatted(order, -1, "둘 다"), admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/col.order"));
    mvc.perform(flows.write(create, column.formatted(order, 1, "개념만"), admin))
        .andExpect(status().isUnprocessableContent());
    // 0보다 작은 예상 건수
    mvc.perform(
            flows.write(
                create,
                """
                {"kind":"테이블","title":"음수","field_values":{"tbl.lname":"음수","tbl.type":"기본",
                 "tbl.view":"둘 다","tbl.rows":-5}}
                """,
                admin))
        .andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.data_column_version")).isEqualTo(2);
    assertThat(count("select count(*) from mlaa.data_table_version")).isEqualTo(2);
    assertThat(count("select count(*) from mlaa.record where kind in ('테이블', '컬럼')")).isEqualTo(4);
  }

  /** 변경 파일을 운영과 같이 변경 파일용 계정으로, 한 트랜잭션으로 돌린다 */
  private void runMoveScript() throws Exception {
    String sql;
    try (InputStream in = getClass().getClassLoader().getResourceAsStream(MOVE_SCRIPT)) {
      assertThat(in).isNotNull();
      sql = new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
    try (Connection migrator = DbAccounts.connect(postgres, DbAccounts.MIGRATOR);
        Statement statement = migrator.createStatement()) {
      migrator.setAutoCommit(false);
      statement.execute(sql);
      migrator.commit();
    }
  }

  /** 값을 값 묶음에 두던 때의 줄로 되돌린다 — 머리 표의 줄을 지우고 값을 값 묶음에 넣는다(관리자 계정 · 트리거를 끄고) */
  private void backToValueBundle() throws Exception {
    StringBuilder sql = new StringBuilder("set session_replication_role = replica;");
    String[][] olds = {
      {order.toString(), orderValues()},
      {line.toString(), lineValues()},
      {orderId.toString(), orderIdValues()},
      {lineOrderId.toString(), lineOrderIdValues()},
      {relation.toString(), relationValues()}
    };
    for (String[] old : olds) {
      sql.append("update mlaa.record_version set field_values = '")
          .append(old[1].replace("'", "''"))
          .append("'::jsonb where rec_id = '")
          .append(old[0])
          .append("';");
    }
    sql.append("delete from mlaa.data_table_version; delete from mlaa.data_column_version;")
        .append("delete from mlaa.table_relation_version;")
        .append("set session_replication_role = origin;");
    Seeds.run(postgres, sql.toString());
  }

  private long headRows() throws SQLException {
    return count(
        "select (select count(*) from mlaa.data_table_version)"
            + " + (select count(*) from mlaa.data_column_version)"
            + " + (select count(*) from mlaa.table_relation_version)");
  }

  @Test
  void 값_묶음에_값이_든_옛_줄은_변경_파일이_머리_표로_옮기고_다시_돌려도_같다() throws Exception {
    load();
    List<JsonNode> before = allValues();
    JsonNode tablesBefore = read("/api/v1/projects/" + project + "/data-design/tables");
    backToValueBundle();
    assertThat(headRows()).isZero();

    runMoveScript();

    assertThat(headRows()).isEqualTo(5);
    assertThat(
            count(
                "select count(*) from mlaa.record_version v join mlaa.record r on r.id = v.rec_id"
                    + " where r.kind in ('테이블', '컬럼', '테이블 관계') and v.field_values <> '{}'::jsonb"))
        .isZero();
    assertThat(allValues()).isEqualTo(before);
    assertThat(read("/api/v1/projects/" + project + "/data-design/tables")).isEqualTo(tablesBefore);
    // 잠깐 푼 것은 다시 걸려 있다 — 버전 줄은 고치지 못하고, 다섯 표 모두 행 단위 격리가 강제돼 있다
    assertThatThrownBy(
            () -> Seeds.run(postgres, "update mlaa.record_version set title = '고침' where ver = 1"))
        .hasMessageContaining("record_version");
    assertThat(
            count(
                "select count(*) from pg_class where relnamespace = 'mlaa'::regnamespace"
                    + " and relname in ('record', 'record_version', 'data_table_version',"
                    + " 'data_column_version', 'table_relation_version') and relforcerowsecurity"))
        .isEqualTo(5);

    // 다시 돌려도 같다
    runMoveScript();
    assertThat(headRows()).isEqualTo(5);
    assertThat(allValues()).isEqualTo(before);
  }

  @Test
  void 옮기지_못하는_옛_줄이_있으면_변경_파일이_멈추고_아무것도_바뀌지_않는다() throws Exception {
    load();
    backToValueBundle();

    // 수 칸에 글로 든 수 — 머리 표에는 수로 들어가지만 값 묶음의 값과 같지 않다
    Seeds.run(
        postgres,
        "set session_replication_role = replica; update mlaa.record_version set field_values ="
            + " field_values || '{\"tbl.rows\": \"1200\"}'::jsonb where rec_id = '"
            + order
            + "'; set session_replication_role = origin;");
    assertThatThrownBy(this::runMoveScript).hasMessageContaining("값이 다른 버전이 있습니다");
    assertThat(headRows()).isZero();

    // 머리 표의 값 목록에 없는 값 — 머리 표의 제약에 걸린다
    Seeds.run(
        postgres,
        "set session_replication_role = replica; update mlaa.record_version set field_values ="
            + " field_values || '{\"tbl.rows\": 1200, \"tbl.view\": \"개념만\"}'::jsonb where rec_id = '"
            + order
            + "'; set session_replication_role = origin;");
    assertThatThrownBy(this::runMoveScript).isInstanceOf(SQLException.class);
    assertThat(headRows()).isZero();
    assertThat(
            count(
                "select count(*) from mlaa.record_version v join mlaa.record r on r.id = v.rec_id"
                    + " where r.kind in ('테이블', '컬럼', '테이블 관계') and v.field_values = '{}'::jsonb"))
        .isZero();
    // 멈춘 뒤에도 잠깐 푼 것은 되돌려져 있다(한 트랜잭션)
    assertThat(
            count(
                "select count(*) from pg_class where oid = 'mlaa.record_version'::regclass"
                    + " and relforcerowsecurity"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from pg_trigger where tgrelid = 'mlaa.record_version'::regclass"
                    + " and tgname = 'tg_record_version__guard' and tgenabled = 'O'"))
        .isEqualTo(1);
  }

  /** 변경 요청을 승인 화면(영향 미리보기의 지문을 실은)과 패스키 재확인으로 승인받아 반영한다 */
  private void approveAndApply(String request) throws Exception {
    String fingerprint =
        read("/api/v1/change-requests/" + request + "/impact-preview")
            .path("fingerprint")
            .asString();
    JsonNode opened =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"변경 요청\",\"target_id\":\"%s\",\"target_version\":0,\"impact_fingerprint\":\"%s\"}"
                            .formatted(request, fingerprint),
                        admin))
                .andExpect(status().isCreated()));
    String approval =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/approvals",
                            "{\"challenge_id\":\"%s\",\"credential\":%s}"
                                .formatted(
                                    opened.path("id").asString(),
                                    flows.assertion(adminDevice, opened.path("public_key"))),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.write(
                "/api/v1/change-requests/" + request + "/apply",
                "{\"approval_id\":\"%s\"}".formatted(approval),
                admin))
        .andExpect(status().isOk());
  }

  @Test
  void 변경_요청을_반영하면_머리_표에_새_버전의_줄이_생기고_바꾸지_않은_칸은_이어진다() throws Exception {
    load();
    flows.grantApprover(postgres, admin, project);
    String request =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/change-requests",
                            """
                            {"reason":"컬럼 차례와 관계 차수를 고친다","targets":[
                              {"target_id":"%s","seen_ver":1,"changes":[
                                {"path":{"field":"col.order"},"new_value":3},
                                {"path":{"field":"col.pii"},"new_value":false}]},
                              {"target_id":"%s","seen_ver":1,"changes":[
                                {"path":{"field":"trl.card"},"new_value":"1:1"}]}]}
                            """
                                .formatted(lineOrderId, relation),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    // 올리기만 해서는 머리 표가 바뀌지 않는다
    assertThat(
            count(
                "select count(*) from mlaa.data_column_version where rec_id = '"
                    + lineOrderId
                    + "'"))
        .isEqualTo(1);

    approveAndApply(request);

    // 반영한 판은 머리 표에 새 줄로 놓이고, 앞 판의 줄은 그대로다. 값 묶음은 비어 있다
    assertThat(
            text(
                "select string_agg(concat_ws(':', ver, sort_order, pii, enc, len, coalesce(pname, '-')),"
                    + " ',' order by ver) from mlaa.data_column_version where rec_id = '"
                    + lineOrderId
                    + "'"))
        .isEqualTo("1:0:t:t:36:-,2:3:f:t:36:-");
    assertThat(
            text(
                "select string_agg(concat_ws(':', ver, card, on_delete), ',' order by ver)"
                    + " from mlaa.table_relation_version where rec_id = '"
                    + relation
                    + "'"))
        .isEqualTo("1:1:N:막음,2:1:1:막음");
    assertThat(
            count(
                "select count(*) from mlaa.record_version where rec_id in ('"
                    + lineOrderId
                    + "', '"
                    + relation
                    + "') and ver = 2 and proposal_id is not null and field_values = '{}'::jsonb"))
        .isEqualTo(2);

    // 읽은 값 묶음은 바꾼 칸만 다르고 나머지는 앞 판에서 이어진다
    JsonNode column = json(lineOrderIdValues());
    ((tools.jackson.databind.node.ObjectNode) column).put("col.order", 3).put("col.pii", false);
    assertThat(values(lineOrderId)).isEqualTo(column);
    JsonNode rel = json(relationValues());
    ((tools.jackson.databind.node.ObjectNode) rel).put("trl.card", "1:1");
    assertThat(values(relation)).isEqualTo(rel);
    JsonNode detail = read("/api/v1/records/" + line + "/table-detail");
    assertThat(detail.path("columns").get(0).path("field_values")).isEqualTo(column);
    assertThat(detail.path("relations").get(0).path("field_values")).isEqualTo(rel);
  }
}
