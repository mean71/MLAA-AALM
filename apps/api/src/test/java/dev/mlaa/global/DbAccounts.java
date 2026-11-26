package dev.mlaa.global;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 시험 컨테이너의 DB 접속 계정 — 운영과 같은 셋(변경 파일용 · 앱용 · 일괄 처리용)에 로그인을 연다.
 *
 * <p>비밀번호는 실행 때마다 새로 만든다(저장소에 두지 않는다). 관리자 계정은 이 준비에만 쓴다.
 */
final class DbAccounts {

  static final String MIGRATOR = "mlaa_migrator";
  static final String APP = "mlaa_app";
  static final String MAINTENANCE = "mlaa_maintenance";

  private static final String PASSWORD = UUID.randomUUID().toString();
  private static final Set<String> opened = new HashSet<>();

  private DbAccounts() {}

  /** 세 계정에 로그인을 열고(한 컨테이너에 한 번) 그 비밀번호를 돌려준다. */
  static synchronized String password(PostgreSQLContainer postgres) {
    if (opened.add(postgres.getContainerId())) {
      try (Connection connection =
              DriverManager.getConnection(
                  postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
          Statement statement = connection.createStatement()) {
        for (String role : new String[] {MIGRATOR, APP, MAINTENANCE}) {
          statement.execute("alter role " + role + " login password '" + PASSWORD + "'");
        }
        statement.execute(
            "grant create on database \"" + postgres.getDatabaseName() + "\" to " + MIGRATOR);
      } catch (SQLException e) {
        throw new IllegalStateException("시험 DB 계정을 준비하지 못했다", e);
      }
    }
    return PASSWORD;
  }

  static Connection connect(PostgreSQLContainer postgres, String role) throws SQLException {
    return DriverManager.getConnection(postgres.getJdbcUrl(), role, password(postgres));
  }
}
