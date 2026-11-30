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
 * 요구 모듈 보완의 DB 정책 시험 — 담당 · 공통 기능 영역 · 결재 요청 · 상위 요구 · 긴 글 값 · 요청 기록 · 사람 링크 겹침이 DB에서 지켜지는지.
 *
 * <p>시험 파일(db/policy/w6-*.sql)의 단계를 차례대로 돌린다. 변경 파일은 끝까지 넣은 DB에서 돈다 — 뒤 물결의 변경 파일이 앞 물결의 규칙을 깨지
 * 않는지도 함께 본다.
 */
@Testcontainers
class RequirementModuleDbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    return PolicyRunner.tests(postgres, "w6-");
  }
}
