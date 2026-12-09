package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PolicyRunner;
import java.io.IOException;
import java.io.InputStream;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 상세 설계 · 권한 설계 줄 표(상태 · 전이 · 역할 · 행위 · 셀)의 DB 정책 시험 — 조직 경계 · 넣기만 · 줄 ID · 겹침 · 조건 셀의 조건 글이 DB에서
 * 지켜지는지.
 *
 * <p>시험 파일(db/policy/w25-*.sql)의 단계를 차례대로 돌린다. 변경 파일은 끝까지 넣은 DB에서 돈다 — 뒤 물결의 변경 파일이 앞 물결의 규칙을 깨지
 * 않는지도 함께 본다.
 */
@Testcontainers
class DesignLineDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "w25-");
  }

  @Test
  void 기록_종류_CHECK는_계약의_종류_목록과_정확히_같다() throws IOException, SQLException {
    List<String> expected = new ArrayList<>();
    try (InputStream in = getClass().getResourceAsStream("/openapi/mlaa.json")) {
      assertThat(in).isNotNull();
      JsonNode parameters =
          JsonMapper.builder()
              .build()
              .readTree(in)
              .path("paths")
              .path("/api/v1/projects/{project_id}/records")
              .path("get")
              .path("parameters");
      for (JsonNode parameter : parameters) {
        if (parameter.path("name").asString().equals("kind")
            && parameter.path("in").asString().equals("query")) {
          for (JsonNode kind : parameter.path("schema").path("enum")) {
            expected.add(kind.asString());
          }
        }
      }
    }
    assertThat(expected).isNotEmpty().doesNotHaveDuplicates();

    Map<String, String> constraints =
        Map.of(
            "mlaa.record", "record_kind_check",
            "mlaa.record_kind_rule", "record_kind_rule_kind_check",
            "mlaa.audit_log", "audit_log_target_kind_check");
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            admin.prepareStatement(
                """
                select x.m[1]
                from pg_constraint k,
                     lateral regexp_matches(pg_get_constraintdef(k.oid), '''([^'']*)''', 'g') as x(m)
                where k.conrelid = ?::regclass and k.conname = ?
                """)) {
      for (Map.Entry<String, String> constraint : constraints.entrySet()) {
        statement.setString(1, constraint.getKey());
        statement.setString(2, constraint.getValue());
        List<String> actual = new ArrayList<>();
        try (ResultSet rows = statement.executeQuery()) {
          while (rows.next()) {
            actual.add(rows.getString(1));
          }
        }
        assertThat(actual).as(constraint.getValue()).containsExactlyInAnyOrderElementsOf(expected);
      }
    }
  }
}
