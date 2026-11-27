package dev.mlaa.global.testing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.DynamicTest.dynamicTest;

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
import org.junit.jupiter.api.DynamicTest;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * DB 정책 시험 파일의 단계를 차례대로 돌린다.
 *
 * <p>앱이 하는 일은 앱용 계정으로, 영구 삭제 같은 일괄 처리는 일괄 처리용 계정으로 직접 접속해 돈다(운영과 같은 권한). 앞 단계가 넣은 줄을 뒤 단계가 쓰므로 앞에서
 * 실패하면 뒤도 실패할 수 있다 — 맨 앞의 실패부터 본다.
 */
public final class PolicyRunner {

  /** SQL을 돌린 결과 — 출력 줄 전부와 오류(없으면 null) */
  private record Outcome(List<String> lines, @Nullable SQLException error) {

    String lastLine() {
      return lines.isEmpty() ? "" : lines.get(lines.size() - 1);
    }
  }

  private PolicyRunner() {}

  /** 이름이 prefix로 시작하는 시험 파일의 단계마다 시험 하나를 만든다. */
  public static Stream<DynamicTest> tests(PostgreSQLContainer postgres, String prefix)
      throws IOException {
    List<Step> steps = PolicyScript.load(prefix);
    assertThat(steps).isNotEmpty();
    return steps.stream()
        .map(step -> dynamicTest(step.file() + " · " + step.name(), () -> check(postgres, step)));
  }

  private static void check(PostgreSQLContainer postgres, Step step) throws SQLException {
    Outcome outcome = run(postgres, step);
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
  private static Outcome run(PostgreSQLContainer postgres, Step step) throws SQLException {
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
