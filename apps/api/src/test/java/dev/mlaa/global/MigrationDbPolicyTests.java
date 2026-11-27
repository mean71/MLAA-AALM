package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.global.config.DbAccountCheck;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * DB 변경 파일의 틀 시험. 앱과 따로 빈 PostgreSQL 18에 변경 파일용 계정으로 직접 적용해 본다.
 *
 * <p>저장소의 변경 파일(db/migration)은 빈 DB에 끝까지 적용되고 다시 돌려도 바뀌지 않아야 한다. 이미 적용한 파일을 고치면 도구가 거부하는지도 본보기
 * 파일(db/fixture)로 확인한다 — 적용한 파일은 고치지 않고 다음 번호로 고친다는 규칙의 근거다.
 */
@Testcontainers
class MigrationDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  private static Flyway flyway(String schema, String location) {
    return Flyway.configure()
        .dataSource(postgres.getJdbcUrl(), DbAccounts.MIGRATOR, DbAccounts.password(postgres))
        .schemas(schema)
        .locations(location)
        .cleanDisabled(true)
        .load();
  }

  /** 저장소의 변경 파일 — 운영과 같이 스키마 mlaa에, 변경 파일용 계정으로 넣는다(여러 번 불러도 한 번만 적용된다) */
  private static Flyway repoFiles() {
    return flyway("mlaa", "classpath:db/migration");
  }

  private static List<String> names(Connection connection, String sql) throws SQLException {
    List<String> names = new ArrayList<>();
    try (Statement statement = connection.createStatement();
        ResultSet rows = statement.executeQuery(sql)) {
      while (rows.next()) {
        names.add(rows.getString(1));
      }
    }
    return names;
  }

  private static long count(Connection connection, String sql) throws SQLException {
    try (Statement statement = connection.createStatement();
        ResultSet row = statement.executeQuery(sql)) {
      row.next();
      return row.getLong(1);
    }
  }

  @Test
  void 저장소의_변경_파일은_빈_DB에_끝까지_적용된다() {
    Flyway flyway = repoFiles();

    flyway.migrate();

    assertThat(flyway.info().pending()).isEmpty();
    assertThat(flyway.validateWithResult().validationSuccessful).isTrue();
  }

  @Test
  void 다시_돌려도_바뀌지_않는다() {
    Flyway flyway = flyway("repeat", "classpath:db/fixture");

    int first = flyway.migrate().migrationsExecuted;
    int second = flyway.migrate().migrationsExecuted;

    assertThat(first).isEqualTo(1);
    assertThat(second).isZero();
  }

  @Test
  void 적용한_파일을_고치면_거부한다(@TempDir Path dir) throws IOException {
    Path file = dir.resolve("V1__create_probe.sql");
    Files.writeString(
        file, "create table probe (id bigint primary key);\n", StandardCharsets.UTF_8);
    Flyway flyway = flyway("edited", "filesystem:" + dir);
    flyway.migrate();

    Files.writeString(
        file, "create table probe (id bigint primary key, note text);\n", StandardCharsets.UTF_8);

    assertThat(flyway.validateWithResult().validationSuccessful).isFalse();
    assertThatThrownBy(flyway::migrate).isInstanceOf(FlywayException.class);
  }

  @Test
  void 변경_파일로_만든_표의_주인은_변경_파일용_계정이다() throws SQLException {
    flyway("owned", "classpath:db/fixture").migrate();

    try (Connection connection = DbAccounts.connect(postgres, DbAccounts.APP);
        Statement statement = connection.createStatement();
        ResultSet row =
            statement.executeQuery(
                """
                select count(*), count(*) filter (where tableowner = 'mlaa_migrator')
                from pg_tables where schemaname = 'owned'
                """)) {
      row.next();
      assertThat(row.getLong(1)).isGreaterThan(0);
      assertThat(row.getLong(2)).isEqualTo(row.getLong(1));
    }
  }

  @Test
  void 앱의_계정_확인은_앱용_계정만_통과시킨다() throws SQLException {
    flyway("guarded", "classpath:db/fixture").migrate();

    try (Connection app = DbAccounts.connect(postgres, DbAccounts.APP);
        Connection owner = DbAccounts.connect(postgres, DbAccounts.MIGRATOR);
        Connection admin =
            DriverManager.getConnection(
                postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())) {
      DbAccountCheck.verify(app);
      assertThatThrownBy(() -> DbAccountCheck.verify(owner)).hasMessageContaining("표의 주인");
      assertThatThrownBy(() -> DbAccountCheck.verify(admin)).hasMessageContaining("관리자");
    }
  }

  @Test
  void 스키마의_표와_함수는_모두_변경_파일용_계정이_주인이다() throws SQLException {
    repoFiles().migrate();

    try (Connection connection = DbAccounts.connect(postgres, DbAccounts.APP)) {
      assertThat(count(connection, "select count(*) from pg_tables where schemaname = 'mlaa'"))
          .isGreaterThan(40);
      assertThat(
              names(
                  connection,
                  "select tablename from pg_tables"
                      + " where schemaname = 'mlaa' and tableowner <> 'mlaa_migrator'"))
          .isEmpty();
      assertThat(
              names(
                  connection,
                  """
                  select p.proname
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'mlaa' and pg_get_userbyid(p.proowner) <> 'mlaa_migrator'
                  """))
          .isEmpty();
    }
  }

  @Test
  void 조직_칸이_있는_표는_모두_행_단위_격리가_강제된다() throws SQLException {
    repoFiles().migrate();

    try (Connection connection = DbAccounts.connect(postgres, DbAccounts.APP)) {
      assertThat(
              names(
                  connection,
                  """
                  select c.relname
                  from pg_class c
                  join pg_namespace n on n.oid = c.relnamespace
                  join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id'
                  where n.nspname = 'mlaa' and c.relkind = 'r' and not a.attisdropped
                    and not (c.relrowsecurity and c.relforcerowsecurity)
                  """))
          .isEmpty();
    }
  }

  @Test
  void 표_주인도_조직_맥락_없이는_한_줄도_못_본다() throws SQLException {
    repoFiles().migrate();

    try (Connection connection = DbAccounts.connect(postgres, DbAccounts.MIGRATOR)) {
      assertThat(count(connection, "select count(*) from mlaa.organization")).isZero();
      assertThat(count(connection, "select count(*) from mlaa.account")).isZero();
    }
  }

  @Test
  void 앱용_계정은_조직_맥락_없이는_한_줄도_못_보고_지우지도_못한다() throws SQLException {
    repoFiles().migrate();

    try (Connection connection = DbAccounts.connect(postgres, DbAccounts.APP);
        Statement statement = connection.createStatement()) {
      assertThat(count(connection, "select count(*) from mlaa.organization")).isZero();
      assertThatThrownBy(() -> statement.execute("delete from mlaa.organization"))
          .isInstanceOf(SQLException.class)
          .extracting(e -> ((SQLException) e).getSQLState())
          .isEqualTo("42501");
      assertThatThrownBy(() -> statement.execute("create table mlaa.not_allowed (id int)"))
          .isInstanceOf(SQLException.class)
          .extracting(e -> ((SQLException) e).getSQLState())
          .isEqualTo("42501");
    }
  }
}
