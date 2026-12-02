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
 * 고지 문서 버전의 불리한 변경 칸 — 빈 값 없음 · 기본 거짓, 앱 계정은 넣기만 하고 게시한 뒤 고치지 못한다. 안내 기간 판정에 쓰는 고객 조직 수 함수를 앱 계정이
 * 부른다.
 *
 * <p>시험 파일(db/policy/w15-*.sql)의 단계를 차례대로 돌린다.
 */
@Testcontainers
class LegalNoticeDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "w15-");
  }
}
