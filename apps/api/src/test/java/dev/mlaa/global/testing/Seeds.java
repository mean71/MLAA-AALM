package dev.mlaa.global.testing;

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
 * 시험의 씨앗 자료 — 앱 계정이 넣지 못하는 것(운영 제어 · 고지 문서 · 행위 목록 · 제품 기본 역할 · 가입 초대)을 관리자 계정으로 넣는다.
 *
 * <p>운영에서는 이 자료가 변경 파일이나 운영 명령으로 들어온다. 여기서는 시험마다 비우고 다시 넣는다.
 */
public final class Seeds {

  public static final UUID OWNER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a1");

  private Seeds() {}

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

  /** 모든 표를 비운다(변경 이력 표는 그대로) */
  public static void reset(PostgreSQLContainer postgres) throws SQLException {
    run(
        postgres,
        """
        do $$
        declare names text;
        begin
          select string_agg(format('mlaa.%I', tablename), ', ') into names
          from pg_tables where schemaname = 'mlaa' and tablename <> 'flyway_schema_history';
          execute 'truncate table ' || names || ' cascade';
        end $$;
        """);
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
        where kind = '운영 제어 바꿈' order by at desc limit 1;
        """
            .formatted(value, value));
  }

  /** 가입에 필요한 바탕: 고지 문서 둘의 첫 버전, 로그인 전 행위, 제품 기본 주인 역할 */
  public static void signupBase(PostgreSQLContainer postgres) throws SQLException {
    run(
        postgres,
        """
        insert into mlaa.legal_notice_version (kind, ver, body, effective_at, summary, reconsent, posted_at)
        values ('이용약관', 1, '약관 본문', now() - interval '1 day', null, false, now() - interval '2 days'),
               ('개인정보 처리방침', 1, '처리방침 본문', now() - interval '1 day', null, false, now() - interval '2 days');
        insert into mlaa.action (id, agent_ok, mcp_ok, class, name, action_group)
        values ('P-PREAUTH-SIGNUP', false, false, '일반', '가입', '로그인 전'),
               ('P-PREAUTH-LOGIN', false, false, '일반', '로그인', '로그인 전'),
               ('P-SELF', false, false, '일반', '본인', '본인');
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%s', null, '주인', 1);
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%s', 1, null, '주인', now(), '없음');
        """
            .formatted(OWNER_ROLE, OWNER_ROLE));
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
