package dev.mlaa.global.testing;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 시험 컨테이너의 DB 접속 계정 — 운영과 같은 셋(변경 파일용 · 앱용 · 일괄 처리용)에 로그인을 연다.
 *
 * <p>비밀번호는 실행 때마다 새로 만든다(저장소에 두지 않는다). 관리자 계정은 이 준비에만 쓴다.
 */
public final class DbAccounts {

  public static final String MIGRATOR = "mlaa_migrator";
  public static final String APP = "mlaa_app";
  public static final String MAINTENANCE = "mlaa_maintenance";

  private static final String PASSWORD = UUID.randomUUID().toString();
  private static final Set<String> opened = new HashSet<>();

  private DbAccounts() {}

  /** 세 계정에 로그인을 열고(한 컨테이너에 한 번) 그 비밀번호를 돌려준다. */
  public static synchronized String password(PostgreSQLContainer postgres) {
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

  public static Connection connect(PostgreSQLContainer postgres, String role) throws SQLException {
    return DriverManager.getConnection(postgres.getJdbcUrl(), role, password(postgres));
  }

  /** 관리자 계정 — 시험 자료의 씨앗을 넣을 때만 쓴다(앱이 쓰는 계정이 아니다). */
  public static Connection connectAsAdmin(PostgreSQLContainer postgres) throws SQLException {
    return DriverManager.getConnection(
        postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
  }

  /** 저장소의 변경 파일을 운영과 같이 넣는다 — 변경 파일용 계정으로, 스키마 mlaa에. */
  public static void migrate(PostgreSQLContainer postgres) {
    Flyway.configure()
        .dataSource(postgres.getJdbcUrl(), MIGRATOR, password(postgres))
        .schemas("mlaa")
        .locations("classpath:db/migration")
        .cleanDisabled(true)
        .load()
        .migrate();
  }
}
