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
 * 계정에 직접 켜는 권한의 DB 정책 시험 — 직접 허용 · 끔은 추가만이고, 다른 조직의 계정 · 프로젝트 · 역할 할당을 가리키지 못하며, 계정의 유효 행위가 역할에서 온
 * 행위와 직접 켠 행위의 합으로 계산되는지.
 *
 * <p>시험 파일(db/policy/dg-*.sql)의 단계를 차례대로 돌린다. 변경 파일은 끝까지 넣은 DB에서 돈다.
 */
@Testcontainers
class DirectGrantDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "dg-");
  }
}
