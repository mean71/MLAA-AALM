package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * DB 변경 파일의 틀 시험. 앱과 따로 빈 PostgreSQL 18에 직접 적용해 본다.
 *
 * <p>저장소의 변경 파일(db/migration)은 빈 DB에 끝까지 적용되고 다시 돌려도 바뀌지 않아야 한다. 이미 적용한 파일을 고치면 도구가 거부하는지도 본보기
 * 파일(db/fixture)로 확인한다 — 적용한 파일은 고치지 않고 다음 번호로 고친다는 규칙의 근거다.
 */
@Testcontainers
class MigrationTests {

  @Container static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18.6");

  private static Flyway flyway(String schema, String location) {
    return Flyway.configure()
        .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
        .schemas(schema)
        .locations(location)
        .cleanDisabled(true)
        .load();
  }

  @Test
  void 저장소의_변경_파일은_빈_DB에_끝까지_적용된다() {
    Flyway flyway = flyway("repo_files", "classpath:db/migration");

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
}
