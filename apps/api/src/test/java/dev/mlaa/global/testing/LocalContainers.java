package dev.mlaa.global.testing;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

/**
 * 시험과 로컬 실행이 함께 쓰는 컨테이너 — 운영과 같은 PostgreSQL 18.
 *
 * <p>접속 계정도 운영과 같이 가른다: DB 변경 파일은 변경 파일용 계정이, 앱은 앱용 계정이 쓴다. 관리자 계정으로 앱을 띄우면 조직 경계(행 단위 격리)를 건너뛰어
 * 시험이 운영과 달라진다.
 */
@TestConfiguration(proxyBeanMethods = false)
public class LocalContainers {

  @Bean
  PostgreSQLContainer postgres() {
    return newPostgres();
  }

  @Bean
  DynamicPropertyRegistrar dbAccounts(PostgreSQLContainer postgres) {
    return registry -> {
      registry.add("spring.datasource.url", postgres::getJdbcUrl);
      registry.add("spring.datasource.username", () -> DbAccounts.APP);
      registry.add("spring.datasource.password", () -> DbAccounts.password(postgres));
      registry.add("spring.flyway.user", () -> DbAccounts.MIGRATOR);
      registry.add("spring.flyway.password", () -> DbAccounts.password(postgres));
    };
  }

  /** DB 역할 셋을 먼저 만든 빈 PostgreSQL. 역할은 변경 파일이 아니라 DB를 세울 때 한 번 만든다. */
  public static PostgreSQLContainer newPostgres() {
    return new PostgreSQLContainer("postgres:18.6")
        .withCopyFileToContainer(
            MountableFile.forClasspathResource("db/bootstrap/roles.sql"),
            "/docker-entrypoint-initdb.d/01-roles.sql");
  }
}
