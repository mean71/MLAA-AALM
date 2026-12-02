// DB 첫 준비의 변경 파일 단계 — 서버 jar 안의 Flyway와 변경 파일(classpath:db/migration)을 그대로 쓴다.
// 담당 PC에서 db-first-setup.ps1이 jar를 풀어 그 classpath로 이 파일 하나를 실행한다(Java 21 단일 파일 실행).
// 설정은 application.yaml의 spring.flyway 값과 같게 둔다(스키마 mlaa · 적용 전 검사 · 순서 어김 금지 · 지우기 금지).
// 접속 정보는 환경변수로만 받는다: FLYWAY_URL · FLYWAY_USER · FLYWAY_PASSWORD. 비밀번호는 출력하지 않는다.
// 인자: migrate(기본) | info
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;

public class FlywayMigrate {
  public static void main(String[] args) {
    String mode = args.length > 0 ? args[0] : "migrate";
    String url = need("FLYWAY_URL");
    String user = need("FLYWAY_USER");
    String password = need("FLYWAY_PASSWORD");
    if (!user.equals("mlaa_migrator")) {
      fail("변경 파일은 변경 파일용 로그인(mlaa_migrator)으로만 적용한다");
    }
    Flyway flyway =
        Flyway.configure()
            .dataSource(url, user, password)
            .locations("classpath:db/migration")
            .schemas("mlaa")
            .defaultSchema("mlaa")
            .validateOnMigrate(true)
            .outOfOrder(false)
            .cleanDisabled(true)
            .load();
    int pending = flyway.info().pending().length;
    if (mode.equals("info")) {
      MigrationInfo current = flyway.info().current();
      System.out.println("지금 판: " + (current == null ? "(없음)" : current.getVersion()) + " · 적용 대기: " + pending);
      return;
    }
    if (!mode.equals("migrate")) {
      fail("인자는 migrate 또는 info");
    }
    var result = flyway.migrate();
    MigrationInfo current = flyway.info().current();
    System.out.println(
        "적용: "
            + result.migrationsExecuted
            + "개 · 지금 판: "
            + (current == null ? "(없음)" : current.getVersion()));
  }

  private static String need(String name) {
    String v = System.getenv(name);
    if (v == null || v.isBlank()) {
      fail(name + " 환경변수가 없다");
    }
    return v;
  }

  private static void fail(String message) {
    System.err.println(message);
    System.exit(2);
  }
}
