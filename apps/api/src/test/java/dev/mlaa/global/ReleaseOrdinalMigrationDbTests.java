package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 수용 기준 줄의 릴리스를 코드(R1 · R2 · 나중 · 제외)에서 순번으로 바꾸는 변경 파일(V36)의 옮김 규칙을 고정한다. 앞 구조에 옛 값을 넣고 올린 뒤 R1 →
 * 1, R2 → 2, 나중 · 제외 → 빈 값이 되는지, 줄이 지워지지 않는지, 변경 요청에 담긴 옛 값도 같이 옮겨지는지 본다.
 */
@Testcontainers
class ReleaseOrdinalMigrationDbTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  private static final String DATABASE = "release_ordinal";
  private static final String ORGANIZATION = "f0000000-0000-7000-8000-0000000000c0";
  private static final String RECORD = "f0000000-0000-7000-8000-000000000001";
  private static final String REQUEST = "f0000000-0000-7000-8000-000000000002";

  private static String url() {
    return postgres.getJdbcUrl().replace("/" + postgres.getDatabaseName(), "/" + DATABASE);
  }

  private static void migrate(String target) {
    Flyway.configure()
        .dataSource(url(), DbAccounts.MIGRATOR, DbAccounts.password(postgres))
        .schemas("mlaa")
        .locations("classpath:db/migration")
        // 기준 자료 반복 파일은 최신 구조를 가정한다 — 여기서는 구조와 줄 옮김만 본다
        .repeatableSqlMigrationPrefix("NOT_REPEATABLE_")
        .target(target)
        .load()
        .migrate();
  }

  private static Connection admin() throws SQLException {
    return DriverManager.getConnection(url(), postgres.getUsername(), postgres.getPassword());
  }

  private static List<String> lines(String sql) throws SQLException {
    List<String> lines = new ArrayList<>();
    try (Connection admin = admin();
        Statement statement = admin.createStatement();
        ResultSet rows = statement.executeQuery(sql)) {
      while (rows.next()) {
        lines.add(rows.getString(1));
      }
    }
    return lines;
  }

  private static String line(int no, String release) {
    return ("insert into mlaa.acceptance_criterion (rec_id, ver, no, org_id, text, line_no, line_kind,"
            + " release, moscow, cleanup) values ('%s', 1, %d, '%s', '줄', '%d', '수용 기준', '%s',"
            + " '필수', '정리됨');\n")
        .formatted(RECORD, no, ORGANIZATION, no, release);
  }

  private static String requestField(String field, String value) {
    return ("insert into mlaa.change_request_field (cp_id, target_id, field, org_id, new_value)"
            + " values ('%s', '%s', '%s', '%s', '%s');\n")
        .formatted(REQUEST, RECORD, field, ORGANIZATION, value);
  }

  @Test
  void 옛_릴리스_값을_순번과_빈_값으로_옮긴다() throws Exception {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement()) {
      statement.execute("create database " + DATABASE);
      statement.execute("grant create on database " + DATABASE + " to " + DbAccounts.MIGRATOR);
    }
    migrate("35");
    // 부모 줄 없이 옮김 대상 두 표만 채운다(참조 · 트리거를 건너뜀 — 이름 · CHECK 제약은 그대로 검사한다)
    try (Connection admin = admin();
        Statement statement = admin.createStatement()) {
      statement.execute(
          "set session_replication_role = replica;\n"
              + line(0, "R1")
              + line(1, "R2")
              + line(2, "나중")
              + line(3, "제외")
              + requestField("aci_lines#1#aci.release", "\"R2\"")
              + requestField("aci_lines#2#aci.release", "\"나중\"")
              + requestField(
                  "aci_lines#+a#",
                  "{\"aci.text\":\"R1 글은 그대로\",\"aci.release\":\"R1\",\"aci.moscow\":\"필수\"}")
              + requestField(
                  "aci_lines##",
                  "[{\"aci.release\": \"R2\"},{\"aci.release\":\"제외\"},{\"aci.release\":\"R1\"}]")
              + requestField("req.memo", "\"R1\""));
    }

    migrate("36");

    assertThat(
            lines(
                "select no || '|' || coalesce(release::text, '-') from mlaa.acceptance_criterion"
                    + " order by no"))
        .containsExactly("0|1", "1|2", "2|-", "3|-");
    assertThat(
            lines(
                "select field || ' ' || new_value from mlaa.change_request_field order by field"
                    + " collate \"C\""))
        .containsExactly(
            "aci_lines## [{\"aci.release\": 2},{\"aci.release\":null},{\"aci.release\":1}]",
            "aci_lines#+a# {\"aci.text\":\"R1 글은 그대로\",\"aci.release\":1,\"aci.moscow\":\"필수\"}",
            "aci_lines#1#aci.release 2",
            "aci_lines#2#aci.release null",
            "req.memo \"R1\"");
    assertThat(
            lines(
                "select count(*)::text from pg_class where relnamespace = 'mlaa'::regnamespace"
                    + " and relname = 'change_request_field' and relforcerowsecurity"))
        .containsExactly("1");
  }
}
