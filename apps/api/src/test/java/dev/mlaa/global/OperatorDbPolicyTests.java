package dev.mlaa.global;

import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PolicyRunner;
import java.io.IOException;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 운영 조직 · 서비스 범위 · 조직 수 함수 · 환경 표지의 DB 정책 시험 — 운영 조직은 고정 ID 하나뿐, 서비스 범위는 서비스 관리자 계정과 운영 조직 안에서만.
 *
 * <p>앱 계정은 함수로만 조직을 가로지른 수 · 참거짓을 받는다. 시험 파일(db/policy/w8-*.sql)의 단계를 차례대로 돌린다.
 */
@Testcontainers
class OperatorDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "w8-");
  }
}
