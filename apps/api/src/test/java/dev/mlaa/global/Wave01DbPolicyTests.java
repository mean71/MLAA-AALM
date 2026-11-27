package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.DynamicTest.dynamicTest;

import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PolicyScript;
import dev.mlaa.global.testing.PolicyScript.Kind;
import dev.mlaa.global.testing.PolicyScript.Step;
import java.io.IOException;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 물결 0 · 1의 DB 정책 시험 — 조직 경계, 추가만 표, 버전 · 승인 · 변경 요청 · 휴지통의 규칙이 DB에서 지켜지는지.
 *
 * <p>시험 파일(db/policy/*.sql)의 단계를 차례대로 돌린다. 앱이 하는 일은 앱용 계정으로, 영구 삭제 같은 일괄 처리는 일괄 처리용 계정으로 직접 접속해
 * 돈다(운영과 같은 권한). 앞 단계가 넣은 줄을 뒤 단계가 쓰므로 앞에서 실패하면 뒤도 실패할 수 있다 — 맨 앞의 실패부터 본다.
 */
@Testcontainers
class Wave01DbPolicyTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  /** SQL을 돌린 결과 — 출력 줄 전부와 오류(없으면 null) */
  private record Outcome(List<String> lines, @Nullable SQLException error) {

    String lastLine() {
      return lines.isEmpty() ? "" : lines.get(lines.size() - 1);
    }
  }

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @TestFactory
  Stream<DynamicTest> 정책_시험_파일의_단계를_차례대로_돌린다() throws IOException {
    List<Step> steps = PolicyScript.load();
    assertThat(steps).isNotEmpty();
    return steps.stream()
        .map(step -> dynamicTest(step.file() + " · " + step.name(), () -> check(step)));
  }

  private static void check(Step step) throws SQLException {
    Outcome outcome = run(step);
    if (step.kind() == Kind.PLAN) {
      String plan = String.join(" ", outcome.lines());
      assertThat((Throwable) outcome.error()).isNull();
      assertThat(plan).doesNotContain("Seq Scan").containsPattern("Index (Only )?Scan|Bitmap");
      return;
    }
    if (step.kind() == Kind.DO || step.expectOk()) {
      assertThat((Throwable) outcome.error()).as("성공해야 하는 단계").isNull();
    } else {
      assertThat((Throwable) outcome.error()).as("거부되어야 하는 단계").isNotNull();
    }
    if (step.want() != null && outcome.error() == null) {
      assertThat(outcome.lastLine()).isEqualTo(step.want());
    }
  }

  /** 단계마다 새로 접속해 돌린다 — 끝나면 접속을 닫으므로 실패한 트랜잭션은 남지 않는다. */
  private static Outcome run(Step step) throws SQLException {
    List<String> lines = new ArrayList<>();
    try (Connection connection =
            step.account().equals("admin")
                ? DbAccounts.connectAsAdmin(postgres)
                : DbAccounts.connect(postgres, step.account());
        Statement statement = connection.createStatement()) {
      try {
        boolean rows = statement.execute(step.sql());
        while (rows || statement.getUpdateCount() != -1) {
          if (rows) {
            try (ResultSet result = statement.getResultSet()) {
              read(result, lines);
            }
          }
          rows = statement.getMoreResults();
        }
      } catch (SQLException e) {
        return new Outcome(lines, e);
      }
    }
    return new Outcome(lines, null);
  }

  /** 줄마다 칸을 |로 이어 적는다. 빈 값은 빈 글, 참 · 거짓은 t · f. */
  private static void read(ResultSet result, List<String> lines) throws SQLException {
    int columns = result.getMetaData().getColumnCount();
    while (result.next()) {
      List<String> cells = new ArrayList<>();
      for (int i = 1; i <= columns; i++) {
        Object value = result.getObject(i);
        if (value == null) {
          cells.add("");
        } else if (value instanceof Boolean flag) {
          cells.add(flag ? "t" : "f");
        } else {
          cells.add(String.valueOf(result.getString(i)));
        }
      }
      lines.add(String.join("|", cells));
    }
  }
}
