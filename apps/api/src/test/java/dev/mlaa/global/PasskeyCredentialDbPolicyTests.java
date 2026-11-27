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
 * 패스키 자격과 사용자 핸들의 DB 정책 시험 — 등록 때 정해진 칸은 고치지 못하고, 로그인은 자격 ID로 한 줄만 찾아 그 조직 맥락에서 고쳐 쓰는지.
 *
 * <p>시험 파일(db/policy/pk-*.sql)의 단계를 차례대로 돌린다. 변경 파일은 끝까지 넣은 DB에서 돈다 — 뒤 물결의 변경 파일이 앞 물결의 규칙을 깨지
 * 않는지도 함께 본다.
 */
@Testcontainers
class PasskeyCredentialDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "pk-");
  }
}
