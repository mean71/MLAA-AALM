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
 * 가입 문 바꾸기 · 마지막 바꿈 읽기 함수의 DB 정책 시험 — 앱 계정은 운영 제어의 지금 값을 직접 고치지 않고 조직 밖 사건을 직접 읽지 않으며, 함수 둘로만 닿는다.
 * 함수는 서비스 관리자 계정 · 서비스 범위 할당을 표에서 다시 확인하고, 사건과 지금 값 · 공개 승인 기록을 한 처리로 쓴다.
 *
 * <p>시험 파일(db/policy/w13-*.sql)의 단계를 차례대로 돌린다.
 */
@Testcontainers
class ServiceControlDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "w13-");
  }
}
