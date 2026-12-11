package dev.mlaa.global.testing;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 시험의 씨앗 자료 — 앱 계정이 넣지 못하는 것(운영 제어 · 가입 초대)을 관리자 계정으로 넣는다.
 *
 * <p>제품 기준 자료(행위 목록 · 제품 기본 역할 · 고지 문서 첫 판 · 운영 제어 기본값)는 운영과 같이 DB 변경 파일이 넣는다. 시험마다 표를 비운 뒤 같은 변경
 * 파일을 다시 돌려 되살린다 — 시험 소스에 기준 자료를 따로 두지 않는다.
 */
public final class Seeds {

  /** 제품 기본 역할의 고정 ID — 변경 파일(제품 기준 자료)과 같다 */
  public static final UUID OWNER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a1");

  /** 조직 구성원 */
  public static final UUID MEMBER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a2");

  public static final UUID ORG_ADMIN_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a3");
  public static final UUID PROJECT_ADMIN_ROLE =
      UUID.fromString("00000000-0000-7000-8000-0000000000a4");

  /** 편집자 */
  public static final UUID PROJECT_MEMBER_ROLE =
      UUID.fromString("00000000-0000-7000-8000-0000000000a5");

  public static final UUID VIEWER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a6");

  /** 승인자(승인 전용) */
  public static final UUID APPROVER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a7");

  public static final UUID SERVICE_ADMIN_ROLE =
      UUID.fromString("00000000-0000-7000-8000-0000000000a8");

  /**
   * 프로젝트 만들기 하나만 든 조직 역할(시험용 — 제품 기본 역할에는 없다). 조직이 권한 설정에서 만들 역할을 대신한다.
   *
   * @return 그 역할
   */
  public static UUID projectMakerRole(PostgreSQLContainer postgres) throws Exception {
    UUID id = UUID.fromString("00000000-0000-7000-8000-0000000000c9");
    run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%1$s', null, '일반', 1)
          on conflict (id) do nothing;
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%1$s', 1, null, '프로젝트 만드는 사람', now(), '없음') on conflict do nothing;
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        values ('%1$s', 1, 'P-PROJECT-CREATE', null, '조직', '일반', '일반') on conflict do nothing;
        """
            .formatted(id));
    return id;
  }

  /** 제품 기준 자료의 반복 변경 파일 */
  public static final String REFERENCE_DATA = "db/migration/R__제품_기준_자료.sql";

  private Seeds() {}

  /** 접근 기록이 가리킬 연결 줄 하나 — 동의 흐름을 지나지 않는 시험용. 프로그램 · 동의 승인은 없는 값이라 참조 검사를 끄고 넣는다(최고 권한 접속). */
  public static java.util.UUID agentConnection(
      PostgreSQLContainer postgres,
      java.util.UUID organizationId,
      java.util.UUID accountId,
      java.util.UUID projectId,
      boolean write)
      throws SQLException {
    java.util.UUID id = java.util.UUID.randomUUID();
    run(
        postgres,
        """
        begin;
        set local session_replication_role = replica;
        insert into mlaa.agent_connection
          (org_id, id, client_id, acc_id, project_id, name, scope_read, scope_write, consent_apr_id, ver)
        values ('%s', '%s', gen_random_uuid(), '%s', '%s', '시험 연결', true, %s, gen_random_uuid(), 1);
        commit;
        """
            .formatted(organizationId, id, accountId, projectId, write));
    return id;
  }

  public static void run(PostgreSQLContainer postgres, String sql) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement()) {
      statement.execute(sql);
    }
  }

  public static long count(PostgreSQLContainer postgres, String sql) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement();
        ResultSet row = statement.executeQuery(sql)) {
      row.next();
      return row.getLong(1);
    }
  }

  /** 모든 표를 비우고(변경 이력 · DB 환경 표지 · 미리 등록한 에이전트 프로그램은 그대로) 제품 기준 자료를 변경 파일로 되살린다 */
  public static void reset(PostgreSQLContainer postgres) throws SQLException {
    run(
        postgres,
        """
        do $$
        declare names text;
        begin
          select string_agg(format('mlaa.%I', tablename), ', ') into names
          from pg_tables where schemaname = 'mlaa'
            and tablename not in ('flyway_schema_history', 'env_marker', 'agent_client');
          execute 'truncate table ' || names || ' cascade';
        end $$;
        """);
    referenceData(postgres);
  }

  /** 제품 기준 자료의 변경 파일을 그대로 한 트랜잭션에 다시 돌린다(운영의 반복 적용과 같은 SQL) */
  public static void referenceData(PostgreSQLContainer postgres) throws SQLException {
    String sql;
    try (InputStream in = Seeds.class.getClassLoader().getResourceAsStream(REFERENCE_DATA)) {
      if (in == null) {
        throw new IllegalStateException("제품 기준 자료 변경 파일이 없다: " + REFERENCE_DATA);
      }
      sql = new String(in.readAllBytes(), StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new IllegalStateException("제품 기준 자료 변경 파일을 읽지 못했다", e);
    }
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement()) {
      admin.setAutoCommit(false);
      statement.execute(sql);
      admin.commit();
    }
  }

  /** 가입 문의 지금 값 */
  public static void gate(PostgreSQLContainer postgres, String value) throws SQLException {
    run(
        postgres,
        """
        delete from mlaa.service_control_current where ctrl = '가입 문';
        insert into mlaa.outside_event (id, kind, at, ctrl, ctrl_value)
        values (gen_random_uuid(), '운영 제어 바꿈', clock_timestamp(), '가입 문', '%s');
        insert into mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
        select '가입 문', '%s', id, at from mlaa.outside_event
        where kind = '운영 제어 바꿈' and ctrl = '가입 문' order by at desc limit 1;
        """
            .formatted(value, value));
  }

  /** 시험에서 사용할 상한은 제품 기본값과 구별한다. */
  public static void dailySignupLimit(PostgreSQLContainer postgres, int limit) throws SQLException {
    run(
        postgres,
        """
        insert into mlaa.outside_event (id, kind, at, ctrl, ctrl_value)
        values (gen_random_uuid(), '운영 제어 바꿈', clock_timestamp(), '하루 가입 상한', '%1$s');
        insert into mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
        select '하루 가입 상한', '%1$s', id, at from mlaa.outside_event
          where ctrl = '하루 가입 상한' order by at desc limit 1
        on conflict (ctrl) do update set ctrl_value = excluded.ctrl_value,
          changed_event_id = excluded.changed_event_id, changed_at = excluded.changed_at;
        """
            .formatted(limit));
  }

  /** 가입 인증번호의 서비스 전체 하루 상한 — 제품 기본값과 구별한다 */
  public static void dailyCodeLimit(PostgreSQLContainer postgres, int limit) throws SQLException {
    run(
        postgres,
        """
        insert into mlaa.outside_event (id, kind, at, ctrl, ctrl_value)
        values (gen_random_uuid(), '운영 제어 바꿈', clock_timestamp(), '인증번호 하루 상한', '%1$s');
        insert into mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
        select '인증번호 하루 상한', '%1$s', id, at from mlaa.outside_event
          where ctrl = '인증번호 하루 상한' order by at desc limit 1
        on conflict (ctrl) do update set ctrl_value = excluded.ctrl_value,
          changed_event_id = excluded.changed_event_id, changed_at = excluded.changed_at;
        """
            .formatted(limit));
  }

  /** 가입 시험의 바탕 — 하루 가입 상한 · 인증번호 하루 상한만 넉넉히(기준 자료는 변경 파일이 넣었다. 가입 문은 시험마다 gate로) */
  public static void signupBase(PostgreSQLContainer postgres) throws SQLException {
    dailySignupLimit(postgres, 1000);
    dailyCodeLimit(postgres, 1000);
  }

  /** 가입 초대 하나 — 발급자 계정 없이 넣으려고 참조 검사를 잠깐 끈다 */
  public static void invitation(PostgreSQLContainer postgres, String code) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement off = admin.createStatement();
        PreparedStatement statement =
            admin.prepareStatement(
                "insert into mlaa.signup_invitation (id, code, expire, issuer_id)"
                    + " values (?, ?, now() + interval '1 day', ?)")) {
      off.execute("set session_replication_role = replica");
      statement.setObject(1, UUID.randomUUID());
      statement.setBytes(2, sha256(code));
      statement.setObject(3, UUID.randomUUID());
      statement.execute();
    }
  }

  private static byte[] sha256(String value) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
