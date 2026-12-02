package dev.mlaa.global.config;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import javax.sql.DataSource;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * DB 환경 표지 대조 — 붙은 DB의 표지(환경 이름 · 계정 ID)가 이 서버의 환경(MK1_ENV · mlaa.env.account-id)과 같아야 뜬다.
 *
 * <p>시험 서버가 운영 DB에, 복원한 DB가 옛 환경 값 그대로 붙는 일을 막는다. 표지 줄이 없거나 다르면 뜨지 않는다. 끌 수 없다(설정 값 목록 S-16). 로컬은
 * 변경 파일을 적용한 뒤 표지를 넣으므로 이 검사는 모든 빈이 만들어진 뒤(변경 파일 적용 뒤)에 돈다.
 */
@Component
public class EnvMarkerCheck implements SmartInitializingSingleton {

  private final DataSource dataSource;
  private final Environment environment;
  private final EnvironmentProperties properties;

  EnvMarkerCheck(DataSource dataSource, Environment environment, EnvironmentProperties properties) {
    this.dataSource = dataSource;
    this.environment = environment;
    this.properties = properties;
  }

  @Override
  public void afterSingletonsInstantiated() {
    String env = environment.getProperty("MK1_ENV", "");
    try (Connection connection = dataSource.getConnection()) {
      verify(connection, env, properties.accountId());
    } catch (SQLException e) {
      throw new IllegalStateException("DB 환경 표지를 읽지 못했다 — 서버를 띄우지 않는다", e);
    }
  }

  /** 표지가 없거나 환경 이름 · 계정 ID가 다르면 예외를 던진다. */
  public static void verify(Connection connection, String env, String accountId)
      throws SQLException {
    try (Statement statement = connection.createStatement();
        ResultSet row = statement.executeQuery("select env, account_id from mlaa.env_marker")) {
      if (!row.next()) {
        throw new IllegalStateException("DB 환경 표지 줄이 없다 — DB를 세울 때 환경 이름과 계정 ID를 넣어야 서버가 뜬다");
      }
      String markedEnv = row.getString(1);
      String markedAccount = row.getString(2);
      if (!markedEnv.equals(env) || !markedAccount.equals(accountId)) {
        throw new IllegalStateException(
            "DB 환경 표지("
                + markedEnv
                + " · "
                + markedAccount
                + ")가 이 서버의 환경("
                + env
                + " · "
                + accountId
                + ")과 다르다 — 다른 환경의 DB에 붙지 않는다");
      }
    }
  }
}
