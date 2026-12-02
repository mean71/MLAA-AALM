package dev.mlaa.global.config;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import javax.sql.DataSource;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.stereotype.Component;

/**
 * 앱이 붙은 DB 계정을 시동 때 확인한다 — 관리자이거나 표의 주인이면 뜨지 않는다.
 *
 * <p>그런 계정은 조직 경계(행 단위 격리)를 건너뛰거나 구조를 바꿀 수 있다. 앱은 앱용 계정으로만 접속한다.
 */
@Component
public class DbAccountCheck implements SmartInitializingSingleton {

  private final DataSource dataSource;

  DbAccountCheck(DataSource dataSource) {
    this.dataSource = dataSource;
  }

  @Override
  public void afterSingletonsInstantiated() {
    try (Connection connection = dataSource.getConnection()) {
      verify(connection);
    } catch (SQLException e) {
      throw new IllegalStateException("앱의 DB 계정을 확인하지 못했다", e);
    }
  }

  /** 접속한 계정이 관리자이거나 표를 가진 주인이면 예외를 던진다. */
  public static void verify(Connection connection) throws SQLException {
    try (Statement statement = connection.createStatement();
        ResultSet row =
            statement.executeQuery(
                """
                select current_user,
                       (select rolsuper or rolbypassrls from pg_roles where rolname = current_user),
                       (select count(*) from pg_tables
                         where tableowner = current_user
                           and schemaname not in ('pg_catalog', 'information_schema'))
                """)) {
      row.next();
      if (row.getBoolean(2)) {
        throw new IllegalStateException(
            "앱이 관리자 권한 계정(" + row.getString(1) + ")으로 접속했다 — 앱용 계정으로 접속해야 한다");
      }
      if (row.getLong(3) > 0) {
        throw new IllegalStateException(
            "앱이 표의 주인 계정(" + row.getString(1) + ")으로 접속했다 — 앱용 계정으로 접속해야 한다");
      }
    }
  }
}
