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
 * API 오류 코드 줄 표의 DB 정책 시험 — 조직 경계 · 넣기만 · 줄 ID · 같은 오류 코드 겹침 · 다른 조직의 오류 코드를 가리키지 못함이 DB에서 지켜지는지.
 *
 * <p>시험 파일(db/policy/w24-*.sql)의 단계를 차례대로 돌린다. 변경 파일은 끝까지 넣은 DB에서 돈다 — 뒤 물결의 변경 파일이 앞 물결의 규칙을 깨지
 * 않는지도 함께 본다.
 */
@Testcontainers
class ApiErrorLineDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "w24-");
  }
}
