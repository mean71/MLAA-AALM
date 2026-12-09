package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationVersion;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 줄이 있는 앞 출시 판(v0.1.1)의 DB를 지금 판으로 올린다 — 배포된 환경이 타는 길이다(빈 DB에 처음부터 넣는 길과 다르다).
 *
 * <p>앞 판의 DB는 그 판의 변경 파일(V1 ~ V14 — 그 뒤로 바뀌지 않았다)과 그 판의 제품 기준 자료 파일(시험 자원에 떠 둔 사본)로 만든다. 거기에 설치 단계가
 * 만드는 운영 조직 · 서비스 관리자, 고객 조직의 소유자 · 조직 관리자 · 프로젝트 관리자, 조직이 만든 역할(버전 둘)을 넣고 지금 판의 변경 파일과 기준 자료를 변경
 * 파일용 계정으로 올린다. 고정하는 것: 올리기와 기준 자료 끝 대조가 통과하고, 프로젝트 만들기와 설정 · 보관을 가른 뒤에도 계정마다 되던 일이 그대로이며, 한 번 더
 * 올려도 같다.
 */
@Testcontainers
class ReleasedDbUpgradeTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  private static final String DATABASE = "released";
  private static final String RELEASED_VERSION = "14";
  private static final String RELEASED_REFERENCE = "classpath:db/upgrade/v0.1.1";
  private static final String OPERATOR = "00000000-0000-7000-8000-0000000000f0";
  private static final String CUSTOMER = "e0000000-0000-7000-8000-0000000000c0";

  /** 계정마다 가진 행위 — 앞 판의 판정이 읽던 식(회수하지 않은 역할 할당 → 보관하지 않은 역할의 지금 버전 → 허용 행위) */
  private static final String HELD_BEFORE =
      """
      select distinct g.subject_id || '|' || ra.action_id || '|' || g.scope_kind || '|'
             || coalesce(g.scope_prj_id::text, '')
      from mlaa.v_effective_grant g
      join mlaa.access_role r on r.id = g.role_id and r.archived_at is null
      join mlaa.role_allowed_action ra on ra.role_id = r.id and ra.ver = r.cur_ver
      order by 1
      """;

  /** 계정마다 가진 행위 — 지금 판의 판정이 읽는 계산 한 곳 */
  private static final String HELD_AFTER =
      """
      select distinct subject_id || '|' || action_id || '|' || scope_kind || '|'
             || coalesce(scope_prj_id::text, '')
      from mlaa.v_account_action
      order by 1
      """;

  /** 역할 표와 행위 표 전부 — 다시 올려도 같은지 본다 */
  private static final String ROLE_SNAPSHOT =
      """
      select 'action|' || id || '|' || class || '|' || coalesce(name, '') || '|' || direct_ok || '|'
             || coalesce(sort_no::text, '') from mlaa.action
      union all
      select 'role|' || id || '|' || cur_ver || '|' || (archived_at is null) from mlaa.access_role
      union all
      select 'allowed|' || role_id || '|' || ver || '|' || action_id || '|' || scope
        from mlaa.role_allowed_action
      union all
      select 'grantable|' || role_id || '|' || ver || '|' || action_id || '|' || scope
        from mlaa.role_grantable_action
      union all
      select 'grant|' || id || '|' || role_id || '|' || scope_kind from mlaa.role_grant
      order by 1
      """;

  private static String url() {
    return postgres.getJdbcUrl().replace("/" + postgres.getDatabaseName(), "/" + DATABASE);
  }

  private static FluentConfiguration flyway(String location) {
    return Flyway.configure()
        .dataSource(url(), DbAccounts.MIGRATOR, DbAccounts.password(postgres))
        .schemas("mlaa")
        .locations(location)
        .cleanDisabled(true);
  }

  private static MigrationVersion version(String script) {
    return MigrationVersion.fromVersion(script.substring(1, script.indexOf("__")));
  }

  private static List<String> upgradeScripts(Flyway current) throws IOException {
    List<String> scripts = new ArrayList<>();
    for (Resource file :
        new PathMatchingResourcePatternResolver()
            .getResources("classpath:db/migration/V*__*.sql")) {
      String script = file.getFilename();
      assertThat(script).isNotNull();
      if (version(script).compareTo(MigrationVersion.fromVersion(RELEASED_VERSION)) > 0) {
        scripts.add(script);
      }
    }
    scripts.sort(Comparator.comparing(ReleasedDbUpgradeTests::version));
    // 반복 파일은 앞 판과 체크섬이 같은 파일을 빼고, 이번 올리기에서 실행될 것만 센다.
    Arrays.stream(current.info().pending())
        .filter(migration -> migration.getVersion() == null)
        .map(MigrationInfo::getScript)
        .forEach(scripts::add);
    return scripts;
  }

  private static Connection admin() throws SQLException {
    return DriverManager.getConnection(url(), postgres.getUsername(), postgres.getPassword());
  }

  private static List<String> lines(String sql) throws SQLException {
    List<String> lines = new ArrayList<>();
    try (Connection admin = admin();
        Statement statement = admin.createStatement();
        ResultSet rows = statement.executeQuery(sql)) {
      while (rows.next()) {
        lines.add(rows.getString(1));
      }
    }
    return lines;
  }

  private static long count(String sql) throws SQLException {
    return Long.parseLong(lines("select (" + sql + ")::text").get(0));
  }

  private static void run(String sql) throws SQLException {
    try (Connection admin = admin();
        Statement statement = admin.createStatement()) {
      statement.execute(sql);
    }
  }

  /** 한 계정이 가진 행위를 「행위|범위 종류」로 */
  private static List<String> held(List<String> all, String account) {
    return all.stream()
        .filter(line -> line.startsWith(account + "|"))
        .map(line -> line.split("\\|", -1))
        .map(parts -> parts[1] + "|" + parts[2])
        .toList();
  }

  private static String account(int n) {
    return "e0000000-0000-7000-8000-00000000a00" + n;
  }

  private static String role(int n) {
    return "e0000000-0000-7000-8000-00000000b00" + n;
  }

  /** 앞 판의 구조(V14까지)와 그 판의 기준 자료 — 운영에서 그 판을 배포했을 때와 같은 차례 · 같은 계정 */
  private static void releasedDatabase() throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement()) {
      statement.execute("create database " + DATABASE);
      statement.execute("grant create on database " + DATABASE + " to " + DbAccounts.MIGRATOR);
    }
    flyway("classpath:db/migration")
        .target(RELEASED_VERSION)
        // 지금 판의 기준 자료 파일은 지금 구조를 가정한다 — 이 단계에서는 돌리지 않고 아래에서 앞 판의 것을 넣는다
        .repeatableSqlMigrationPrefix("NOT_REPEATABLE_")
        .load()
        .migrate();
    // 이 위치에는 앞 판의 기준 자료 파일 하나만 있어 이미 넣은 V1 ~ V14가 「없음」으로 보인다 — 이 한 번만 대조를 끈다
    flyway(RELEASED_REFERENCE).validateOnMigrate(false).load().migrate();
  }

  /** 앞 판을 쓰던 서비스에 있을 줄 — 설치 단계 · 가입 · 역할 주기 · 권한 설정이 만드는 모양 그대로(권한 판정에 닿는 표만) */
  private static void seed() throws SQLException {
    String owner = "00000000-0000-7000-8000-0000000000a1";
    String orgAdmin = "00000000-0000-7000-8000-0000000000a3";
    String projectAdmin = "00000000-0000-7000-8000-0000000000a4";
    String serviceAdmin = "00000000-0000-7000-8000-0000000000a8";
    String project = "e0000000-0000-7000-8000-0000000000d1";
    StringBuilder sql = new StringBuilder("begin;\n");
    // 운영 조직 — 소유자 계정(주인 · 조직 범위)과 서비스 관리자 계정(서비스 범위), 근거는 설치
    sql.append(
        """
        insert into mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver)
        values ('%1$s', '운영 조직', '운영 조직', '%2$s', 'Asia/Seoul', 1, 1);
        insert into mlaa.account (id, org_id, kind, ver) values ('%2$s', '%1$s', '소유자', 1);
        insert into mlaa.account (id, org_id, kind, ver) values ('%3$s', '%1$s', '서비스 관리자', 1);
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, org_id, basis_kind, at,
          same_person, role_class, subject_kind)
        values (gen_random_uuid(), '%2$s', '%4$s', 1, '조직', '%1$s', '설치', now(), false, '주인', '소유자'),
               (gen_random_uuid(), '%3$s', '%5$s', 1, '서비스', '%1$s', '설치', now(), false, '서비스',
                '서비스 관리자');
        """
            .formatted(OPERATOR, account(1), account(2), owner, serviceAdmin));
    // 고객 조직 — 소유자(3) · 조직 관리자(4) · 프로젝트 관리자(5) · 조직 역할을 받은 업무 계정 둘(6 · 7)
    sql.append(
        """
        insert into mlaa.organization (id, name, kind, owner_id, tz, auth_ver, ver)
        values ('%1$s', '올리기 시험 조직', '고객 조직', '%2$s', 'Asia/Seoul', 1, 1);
        insert into mlaa.account (id, org_id, kind, ver) values ('%2$s', '%1$s', '소유자', 1);
        insert into mlaa.account (id, org_id, kind, ver)
        values ('%3$s', '%1$s', '작업', 1), ('%4$s', '%1$s', '작업', 1), ('%5$s', '%1$s', '작업', 1),
               ('%6$s', '%1$s', '작업', 1);
        insert into mlaa.project (id, org_id, name, creator_id, archived, ver)
        values ('%7$s', '%1$s', '올리기 시험 프로젝트', '%4$s', false, 1);
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id,
          basis_kind, at, same_person, role_class, subject_kind)
        values ('e0000000-0000-7000-8000-00000000e001', '%2$s', '%8$s', 1, '조직', null, '%1$s', '가입', now(),
                false, '주인', '소유자'),
               (gen_random_uuid(), '%4$s', '%10$s', 1, '프로젝트', '%7$s', '%1$s', '프로젝트 만든 사람', now(),
                false, '일반', '작업');
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id, by_id,
          basis_kind, basis_grant_id, basis_judged_ver, at, same_person, role_class, subject_kind)
        values (gen_random_uuid(), '%3$s', '%9$s', 1, '조직', null, '%1$s', '%2$s', '명시 할당',
                'e0000000-0000-7000-8000-00000000e001', 1, now(), false, '일반', '작업');
        """
            .formatted(
                CUSTOMER,
                account(3),
                account(4),
                account(5),
                account(6),
                account(7),
                project,
                owner,
                orgAdmin,
                projectAdmin));
    // 조직이 만든 역할 셋 — 조직 범위로 설정 · 보관을 담은 것(버전 둘 다 담음, 줄 수 있음은 지금 버전에),
    // 프로젝트 범위로 담은 것(지금 버전에만), 받은 사람 없이 보관한 것
    sql.append(organizationRole(role(1), "조직 운영", 2, false));
    sql.append(organizationRole(role(2), "프로젝트 운영", 2, false));
    sql.append(organizationRole(role(3), "옛 운영", 1, true));
    sql.append(allowed(role(1), 1, "조직", "P-PROJECT", "P-VIEW-META"));
    sql.append(allowed(role(1), 2, "조직", "P-GRANT", "P-PROJECT", "P-VIEW-META"));
    sql.append(
        """
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
        values ('%1$s', 2, 'P-PROJECT', '%2$s', '조직'), ('%1$s', 2, 'P-VIEW-META', '%2$s', '조직');
        """
            .formatted(role(1), CUSTOMER));
    sql.append(allowed(role(2), 1, "프로젝트", "P-VIEW-CONTENT"));
    sql.append(allowed(role(2), 2, "프로젝트", "P-PROJECT", "P-VIEW-CONTENT"));
    sql.append(allowed(role(3), 1, "조직", "P-PROJECT"));
    sql.append(
        """
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id, by_id,
          basis_kind, basis_grant_id, basis_judged_ver, at, same_person, role_class, subject_kind)
        values (gen_random_uuid(), '%2$s', '%4$s', 2, '조직', null, '%1$s', '%6$s', '명시 할당',
                'e0000000-0000-7000-8000-00000000e001', 1, now(), false, '일반', '작업'),
               (gen_random_uuid(), '%3$s', '%5$s', 2, '프로젝트', '%7$s', '%1$s', '%6$s', '명시 할당',
                'e0000000-0000-7000-8000-00000000e001', 1, now(), false, '일반', '작업');
        """
            .formatted(CUSTOMER, account(6), account(7), role(1), role(2), account(3), project));
    sql.append("commit;\n");
    run(sql.toString());
  }

  private static String organizationRole(String id, String name, int versions, boolean archived) {
    StringBuilder sql = new StringBuilder();
    sql.append(
        "insert into mlaa.access_role (id, org_id, archived_at, class, cur_ver) values ('%s', '%s', %s, '일반', %d);\n"
            .formatted(id, CUSTOMER, archived ? "now()" : "null", versions));
    for (int version = 1; version <= versions; version++) {
      sql.append(
          "insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen) values ('%s', %d, '%s', '%s', now(), '없음');\n"
              .formatted(id, version, CUSTOMER, name));
    }
    return sql.toString();
  }

  private static String allowed(String roleId, int version, String scope, String... actions) {
    StringBuilder sql = new StringBuilder();
    for (String action : actions) {
      sql.append(
          "insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class) values ('%s', %d, '%s', '%s', '%s', '일반', '일반');\n"
              .formatted(roleId, version, action, CUSTOMER, scope));
    }
    return sql.toString();
  }

  private static void runReferenceFileAsMigrator() throws SQLException, IOException {
    String sql;
    try (InputStream in =
        ReleasedDbUpgradeTests.class.getClassLoader().getResourceAsStream(Seeds.REFERENCE_DATA)) {
      assertThat(in).isNotNull();
      sql = new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
    try (Connection migrator =
            DriverManager.getConnection(url(), DbAccounts.MIGRATOR, DbAccounts.password(postgres));
        Statement statement = migrator.createStatement()) {
      migrator.setAutoCommit(false);
      statement.execute(sql);
      migrator.commit();
    }
  }

  @Test
  void 줄이_있는_앞_출시_판의_DB를_지금_판으로_올려도_계정마다_되던_일이_그대로다() throws Exception {
    releasedDatabase();
    seed();
    assertThat(
            lines(
                "select version from mlaa.flyway_schema_history where version is not null"
                    + " order by installed_rank desc limit 1"))
        .containsExactly(RELEASED_VERSION);
    assertThat(count("select count(*) from mlaa.action")).isEqualTo(60);
    List<String> before = lines(HELD_BEFORE);
    long settingsRows =
        count("select count(*) from mlaa.role_allowed_action where action_id = 'P-PROJECT'");
    long grantableRows =
        count("select count(*) from mlaa.role_grantable_action where action_id = 'P-PROJECT'");
    assertThat(held(before, account(2))).isNotEmpty();

    // 올리기 — 운영과 같이 변경 파일용 계정으로. 기준 자료 끝의 대조가 어긋나면 여기서 멈춘다
    Flyway current = flyway("classpath:db/migration").load();
    List<String> expectedScripts = upgradeScripts(current);
    long installedRank = count("select max(installed_rank) from mlaa.flyway_schema_history");
    int applied = current.migrate().migrationsExecuted;

    assertThat(applied).isEqualTo(expectedScripts.size());
    assertThat(current.info().pending()).isEmpty();
    assertThat(current.validateWithResult().validationSuccessful).isTrue();
    assertThat(
            lines(
                "select script from mlaa.flyway_schema_history"
                    + " where success and installed_rank > "
                    + installedRank
                    + " order by installed_rank"))
        .containsExactlyElementsOf(expectedScripts);
    assertThat(count("select count(*) from mlaa.action")).isEqualTo(61);
    assertThat(lines("select id from mlaa.action where direct_ok"))
        .containsExactly("P-PROJECT-CREATE");

    // 옮겨진 줄 — 조직 범위로 설정 · 보관을 담은 역할 버전마다 만들기 한 줄(제품 기본 둘 + 조직 역할 버전 셋), 줄 수 있음은 셋
    assertThat(
            lines(
                "select role_id || '|' || ver || '|' || scope from mlaa.role_allowed_action"
                    + " where action_id = 'P-PROJECT-CREATE' order by 1"))
        .containsExactly(
            "00000000-0000-7000-8000-0000000000a1|1|조직",
            "00000000-0000-7000-8000-0000000000a3|1|조직",
            role(1) + "|1|조직",
            role(1) + "|2|조직",
            role(3) + "|1|조직");
    assertThat(
            lines(
                "select role_id || '|' || ver || '|' || scope from mlaa.role_grantable_action"
                    + " where action_id = 'P-PROJECT-CREATE' order by 1"))
        .containsExactly(
            "00000000-0000-7000-8000-0000000000a1|1|조직",
            "00000000-0000-7000-8000-0000000000a3|1|조직",
            role(1) + "|2|조직");
    // 설정 · 보관 줄은 그대로다(옮김은 더하기만)
    assertThat(count("select count(*) from mlaa.role_allowed_action where action_id = 'P-PROJECT'"))
        .isEqualTo(settingsRows);
    assertThat(
            count("select count(*) from mlaa.role_grantable_action where action_id = 'P-PROJECT'"))
        .isEqualTo(grantableRows);

    // 판정 — 계정마다 늘어난 것은 「조직 범위의 만들기」뿐이고, 그것은 조직 범위로 설정 · 보관을 가졌던 계정에만 붙는다
    List<String> after = lines(HELD_AFTER);
    List<String> gained = new ArrayList<>(after);
    gained.removeAll(before);
    assertThat(before).allMatch(after::contains);
    assertThat(gained)
        .containsExactlyInAnyOrder(
            account(1) + "|P-PROJECT-CREATE|조직|",
            account(3) + "|P-PROJECT-CREATE|조직|",
            account(4) + "|P-PROJECT-CREATE|조직|",
            account(6) + "|P-PROJECT-CREATE|조직|");
    // 소유자 · 조직 관리자 · 조직 범위로 담았던 조직 역할을 받은 계정 — 만들기와 설정 · 보관 둘 다
    for (int n : new int[] {3, 4, 6}) {
      assertThat(held(after, account(n))).contains("P-PROJECT-CREATE|조직", "P-PROJECT|조직");
    }
    // 프로젝트 관리자 · 프로젝트 범위로 담았던 조직 역할을 받은 계정 — 그 프로젝트의 설정 · 보관만, 만들기 없음
    for (int n : new int[] {5, 7}) {
      assertThat(held(after, account(n)))
          .contains("P-PROJECT|프로젝트")
          .noneMatch(line -> line.startsWith("P-PROJECT-CREATE"));
    }
    // 서비스 관리자 계정의 판정은 한 줄도 달라지지 않는다
    assertThat(held(after, account(2))).isEqualTo(held(before, account(2)));
    // 받은 사람 없이 보관한 역할은 보관한 채다
    assertThat(
            count(
                "select count(*) from mlaa.access_role where id = '"
                    + role(3)
                    + "' and archived_at is not null"))
        .isEqualTo(1);
    // 격리 강제가 다시 걸려 있다
    assertThat(
            count(
                "select count(*) from pg_class where relnamespace = 'mlaa'::regnamespace"
                    + " and relname in ('role_grant', 'role_allowed_action', 'role_grantable_action')"
                    + " and relforcerowsecurity"))
        .isEqualTo(3);

    // 한 번 더 올려도, 기준 자료 파일을 다시 돌려도 같다
    List<String> snapshot = lines(ROLE_SNAPSHOT);
    assertThat(flyway("classpath:db/migration").load().migrate().migrationsExecuted).isZero();
    runReferenceFileAsMigrator();
    assertThat(lines(ROLE_SNAPSHOT)).isEqualTo(snapshot);
    assertThat(lines(HELD_AFTER)).isEqualTo(after);
  }
}
