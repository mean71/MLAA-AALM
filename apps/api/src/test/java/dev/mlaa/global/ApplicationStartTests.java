package dev.mlaa.global;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 앱이 시험 DB(운영과 같은 PostgreSQL 18 컨테이너)에 붙어 뜨는지 — 드라이버·DB 변경 도구 연결 확인 */
@Testcontainers
@SpringBootTest
class ApplicationStartTests {

  @Container @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18.6");

  @Test
  void 앱이_뜬다() {}
}
