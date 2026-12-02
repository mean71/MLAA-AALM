package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 제품 기준 자료 — 변경 파일만으로 행위 목록 · 제품 기본 역할 · 고지 문서 첫 판 · 운영 제어 기본값이 들어가는지, 다시 돌려도 같은지, 이미 있는 줄이 파일과 다르면
 * 조용히 넘어가지 않고 멈추는지.
 *
 * <p>빈 PostgreSQL 18에 변경 파일용 계정으로 끝까지 적용한 DB에서 본다(운영과 같은 계정 · 같은 순서).
 */
@Testcontainers
class ReferenceDataDbTests {

  @Container static PostgreSQLContainer postgres = LocalContainers.newPostgres();

  /** 기준 자료 전부를 한 줄씩 글로 — 시각 칸은 빼고(다시 돌리면 달라지는 값) */
  private static final String SNAPSHOT =
      """
      select 'action|' || id || '|' || class || '|' || coalesce(name, '') || '|'
             || coalesce(action_group, '') || '|' || agent_ok || '|' || mcp_ok || '|'
             || coalesce(summary, '') || '|' || coalesce(sort_no::text, '') from mlaa.action
      union all
      select 'role|' || r.id || '|' || r.class || '|' || r.cur_ver || '|' || v.ver || '|' || v.name
        from mlaa.access_role r join mlaa.access_role_version v on v.role_id = r.id
       where r.org_id is null
      union all
      select 'allowed|' || role_id || '|' || ver || '|' || action_id || '|' || scope || '|'
             || role_class || '|' || act_class from mlaa.role_allowed_action where org_id is null
      union all
      select 'grantable|' || role_id || '|' || ver || '|' || action_id || '|' || scope
        from mlaa.role_grantable_action where org_id is null
      union all
      select 'legal|' || kind || '|' || ver || '|' || body from mlaa.legal_notice_version
      union all
      select 'control|' || ctrl || '|' || ctrl_value from mlaa.service_control_current
      order by 1
      """;

  @BeforeAll
  static void migrate() {
    DbAccounts.migrate(postgres);
  }

  @BeforeEach
  void fresh() throws SQLException {
    Seeds.reset(postgres);
  }

  private static List<String> lines(Connection connection, String sql) throws SQLException {
    List<String> lines = new ArrayList<>();
    try (Statement statement = connection.createStatement();
        ResultSet rows = statement.executeQuery(sql)) {
      while (rows.next()) {
        lines.add(rows.getString(1));
      }
    }
    return lines;
  }

  private static List<String> asAdmin(String sql) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres)) {
      return lines(admin, sql);
    }
  }

  private static long one(String sql) throws SQLException {
    return Seeds.count(postgres, sql);
  }

  private static String referenceFile() throws IOException {
    try (InputStream in =
        ReferenceDataDbTests.class.getClassLoader().getResourceAsStream(Seeds.REFERENCE_DATA)) {
      assertThat(in).isNotNull();
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }

  /** 운영의 반복 적용과 같은 계정(변경 파일용)으로 파일을 한 트랜잭션에 다시 돌린다 */
  private static void runAsMigrator() throws SQLException, IOException {
    String sql = referenceFile();
    try (Connection migrator = DbAccounts.connect(postgres, DbAccounts.MIGRATOR);
        Statement statement = migrator.createStatement()) {
      migrator.setAutoCommit(false);
      try {
        statement.execute(sql);
        migrator.commit();
      } catch (SQLException e) {
        migrator.rollback();
        throw e;
      }
    }
  }

  @Test
  void 변경_파일만으로_기준_자료가_들어간다() throws SQLException {
    assertThat(one("select count(*) from mlaa.action")).isEqualTo(60);
    assertThat(one("select count(*) from mlaa.access_role where org_id is null")).isEqualTo(8);
    assertThat(
            asAdmin(
                "select v.name || '|' || r.class from mlaa.access_role r"
                    + " join mlaa.access_role_version v on v.role_id = r.id and v.ver = r.cur_ver"
                    + " where r.org_id is null order by r.id"))
        .containsExactly(
            "소유자|주인",
            "조직 구성원|일반",
            "조직 관리자|일반",
            "프로젝트 관리자|일반",
            "편집자|일반",
            "조회자|일반",
            "승인자|승인 전용",
            "서비스 관리자|서비스");
    // 조직 구성원에는 허용 행위가 없고, 조직 범위의 프로젝트 만들기는 소유자 · 조직 관리자에만
    assertThat(
            asAdmin(
                "select role_id::text from mlaa.role_allowed_action where action_id = 'P-PROJECT'"
                    + " and scope = '조직' and org_id is null order by role_id"))
        .containsExactly(Seeds.OWNER_ROLE.toString(), Seeds.ORG_ADMIN_ROLE.toString());
    assertThat(
            one(
                "select count(*) from mlaa.role_allowed_action where role_id = '"
                    + Seeds.MEMBER_ROLE
                    + "'"))
        .isZero();
    assertThat(
            asAdmin(
                "select distinct act_class || '|' || scope from mlaa.role_allowed_action"
                    + " where role_id = '"
                    + Seeds.SERVICE_ADMIN_ROLE
                    + "'"))
        .containsExactly("서비스|서비스");
    assertThat(
            one(
                "select count(*) from mlaa.role_allowed_action where act_class = '서비스'"
                    + " and role_id <> '"
                    + Seeds.SERVICE_ADMIN_ROLE
                    + "'"))
        .isZero();
    assertThat(
            one(
                "select count(*) from mlaa.action a join mlaa.role_allowed_action ra"
                    + " on ra.action_id = a.id where a.id = 'P-APPROVER-GRANT'"))
        .isEqualTo(2);
    assertThat(asAdmin("select kind || '|' || ver from mlaa.legal_notice_version order by kind"))
        .containsExactlyInAnyOrder("개인정보 처리방침|1", "이용약관|1");
    assertThat(
            asAdmin(
                "select ctrl || '|' || ctrl_value from mlaa.service_control_current order by 1"))
        .containsExactly("가입 문|닫힘", "인증번호 하루 상한|100", "하루 가입 상한|20");
    assertThat(
            one(
                "select count(*) from pg_class where relnamespace = 'mlaa'::regnamespace"
                    + " and relname in ('access_role', 'access_role_version', 'role_allowed_action',"
                    + " 'role_grantable_action') and relrowsecurity and relforcerowsecurity"))
        .isEqualTo(4);
  }

  @Test
  void 앱_계정은_조직_맥락_없이도_제품_기본_역할과_행위를_읽는다() throws SQLException {
    try (Connection app = DbAccounts.connect(postgres, DbAccounts.APP)) {
      assertThat(lines(app, "select count(*)::text from mlaa.access_role")).containsExactly("8");
      assertThat(lines(app, "select count(*)::text from mlaa.role_allowed_action"))
          .containsExactly(String.valueOf(one("select count(*) from mlaa.role_allowed_action")));
      assertThat(lines(app, "select count(*)::text from mlaa.action")).containsExactly("60");
    }
  }

  @Test
  void 두_번_돌려도_줄이_같고_운영에서_바꾼_값은_덮지_않는다() throws Exception {
    List<String> before = asAdmin(SNAPSHOT);
    Seeds.gate(postgres, "열림");

    runAsMigrator();
    runAsMigrator();

    List<String> after = asAdmin(SNAPSHOT);
    assertThat(after).hasSize(before.size());
    assertThat(after).contains("control|가입 문|열림").doesNotContain("control|가입 문|닫힘");
    assertThat(one("select count(*) from mlaa.outside_event where reason = '기본값'")).isEqualTo(3);
  }

  @Test
  void 표를_비운_뒤_다시_돌리면_같은_집합이다() throws SQLException {
    List<String> before = asAdmin(SNAPSHOT);

    Seeds.reset(postgres);

    assertThat(asAdmin(SNAPSHOT)).isEqualTo(before);
  }

  @Test
  void 빠진_줄은_다시_넣고_이미_있는_줄의_칸이_다르면_멈추고_되돌린다() throws Exception {
    String condition =
        " from mlaa.role_allowed_action where role_id = '"
            + Seeds.ORG_ADMIN_ROLE
            + "' and action_id = 'P-PROJECT'";
    Seeds.run(postgres, "delete" + condition);
    runAsMigrator();
    assertThat(one("select count(*)" + condition)).isEqualTo(1);

    Seeds.run(
        postgres, "update mlaa.role_allowed_action set scope = '프로젝트'" + condition.substring(30));

    assertThatThrownBy(ReferenceDataDbTests::runAsMigrator)
        .isInstanceOf(SQLException.class)
        .hasMessageContaining("기준 자료 대조 실패")
        .hasMessageContaining("허용 행위");
    assertThat(
            one(
                "select count(*) from pg_class where relname = 'access_role'"
                    + " and relnamespace = 'mlaa'::regnamespace and relforcerowsecurity"))
        .isEqualTo(1);
  }

  @Test
  void 더_넣은_허용_행위도_파일과_다르다고_멈춘다() {
    assertThatThrownBy(
            () -> {
              Seeds.run(
                  postgres,
                  "insert into mlaa.role_allowed_action"
                      + " (role_id, ver, action_id, org_id, scope, role_class, act_class)"
                      + " values ('"
                      + Seeds.MEMBER_ROLE
                      + "', 1, 'P-REQ', null, '조직', '일반', '일반')");
              runAsMigrator();
            })
        .isInstanceOf(SQLException.class)
        .hasMessageContaining("허용 행위가 1 줄 다릅니다");
  }

  @Test
  void 이미_있는_행위의_판정_칸이나_역할_이름이_파일과_다르면_멈춘다() throws SQLException {
    Seeds.run(postgres, "update mlaa.action set agent_ok = not agent_ok where id = 'P-REQ'");
    assertThatThrownBy(ReferenceDataDbTests::runAsMigrator).hasMessageContaining("행위 1 줄");

    Seeds.reset(postgres);
    Seeds.run(
        postgres,
        "update mlaa.access_role_version set name = '구성원' where role_id = '"
            + Seeds.MEMBER_ROLE
            + "'");
    assertThatThrownBy(ReferenceDataDbTests::runAsMigrator).hasMessageContaining("제품 기본 역할 버전 1 줄");
  }

  @Test
  void 행위의_표시_칸은_파일_값으로_덮어쓴다() throws Exception {
    Seeds.run(
        postgres,
        "update mlaa.action set name = '옛 이름', summary = '옛 풀이', sort_no = null where id = 'P-REQ'");

    runAsMigrator();

    assertThat(
            asAdmin(
                "select name || '|' || summary || '|' || sort_no from mlaa.action where id = 'P-REQ'"))
        .containsExactly("요구 쓰기|요구를 만들고 고치고 보관한다 — 승인된 요구는 변경 요청으로|3");
  }

  @Test
  void 역할에_담을_수_있는_행위만_한_줄_풀이와_차례가_있다() throws SQLException {
    assertThat(
            one(
                "select count(*) from mlaa.action where action_group is not null"
                    + " and summary is not null and sort_no is not null"))
        .isEqualTo(34);
    assertThat(
            one(
                "select count(*) from mlaa.action where action_group is null"
                    + " and (summary is not null or sort_no is not null)"))
        .isZero();
    assertThat(asAdmin("select string_agg(sort_no::text, ',' order by sort_no) from mlaa.action"))
        .containsExactly(
            String.join(
                ",",
                java.util.stream.IntStream.rangeClosed(1, 34).mapToObj(String::valueOf).toList()));
    // 화면에 보이는 이름에 행위 ID · 옛 낱말이 없다
    assertThat(
            one(
                "select count(*) from mlaa.action where action_group is not null"
                    + " and (name ~ 'P-[A-Z]' or name ~ '그룹|등록 키|메타|공유 기준|판단 항목|MCP')"))
        .isZero();
  }

  @Test
  void 변경_파일을_다시_적용해도_더_돌_것이_없다() {
    Flyway flyway =
        Flyway.configure()
            .dataSource(postgres.getJdbcUrl(), DbAccounts.MIGRATOR, DbAccounts.password(postgres))
            .schemas("mlaa")
            .locations("classpath:db/migration")
            .cleanDisabled(true)
            .load();

    assertThat(flyway.migrate().migrationsExecuted).isZero();
    assertThat(flyway.info().pending()).isEmpty();
  }
}
