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
  public static final UUID MEMBER_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a2");
  public static final UUID ORG_ADMIN_ROLE = UUID.fromString("00000000-0000-7000-8000-0000000000a3");
  public static final UUID PROJECT_ADMIN_ROLE =
      UUID.fromString("00000000-0000-7000-8000-0000000000a4");
  public static final UUID PROJECT_MEMBER_ROLE =
      UUID.fromString("00000000-0000-7000-8000-0000000000a5");

  /** 행위 목록 — API 계약의 행위 ID(이름 · 묶음 · 갈래는 개발용 값이다. 정본은 설계의 권한 표) */
  private static final String ACTIONS =
      "P-ACCOUNT-ISSUE,P-ACCOUNT-LINK,P-ASSIGN,P-AUTH-METHOD,P-BASELINE-CHANGE,P-BASELINE-REJECT,P-CHANGE-PROPOSE,"
          + "P-DATA-DESIGN-WRITE,P-GRANT,P-IMPACT-CLOSE,P-MEMBER-WRITE,P-OP-INVITE,P-PLANNING-WRITE,"
          + "P-POLICY-CHANGE,P-PREAUTH-CONTACT,P-PREAUTH-ENROLL,P-PREAUTH-LOGIN,P-PREAUTH-SIGNUP,P-PROJECT,"
          + "P-PUBLIC,P-REQ,P-REVIEW-EXPORT,P-ROLE-WRITE,P-SELF,P-TEAM-WRITE,P-VIEW-CONTENT,P-VIEW-META,"
          + "P-ARCH-WRITE,P-DECISION-WRITE,P-INTERFACE-WRITE,P-RISK-WRITE,P-SCREEN-DESIGN-WRITE,P-TASK,"
          + "P-TEST-WRITE";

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

  /** 바탕 자료: 고지 문서 둘의 첫 버전, 행위 목록, 제품 기본 역할(주인 · 구성원 · 조직 관리자 · 프로젝트 관리자 · 프로젝트 구성원) */
  public static void signupBase(PostgreSQLContainer postgres) throws SQLException {
    dailySignupLimit(postgres, 1000);
    run(
        postgres,
        """
        insert into mlaa.legal_notice_version (kind, ver, body, effective_at, summary, reconsent, posted_at)
        values ('이용약관', 1, '약관 본문', now() - interval '1 day', null, false, now() - interval '2 days'),
               ('개인정보 처리방침', 1, '처리방침 본문', now() - interval '1 day', null, false, now() - interval '2 days');
        insert into mlaa.action (id, agent_ok, mcp_ok, class, name, action_group)
        select a, false, false, '일반', a, '개발용' from unnest(string_to_array('%s', ',')) as a;
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%s', null, '주인', 1);
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%s', 1, null, '주인', now(), '없음');
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        select '%s', 1, id, null, '조직', '주인', '일반' from mlaa.action;
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
        select '%s', 1, id, null, '조직' from mlaa.action;
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%s', null, '일반', 1);
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%s', 1, null, '구성원', now(), '없음');
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        values ('%s', 1, 'P-VIEW-META', null, '조직', '일반', '일반');
        """
            .formatted(
                ACTIONS,
                OWNER_ROLE,
                OWNER_ROLE,
                OWNER_ROLE,
                OWNER_ROLE,
                MEMBER_ROLE,
                MEMBER_ROLE,
                MEMBER_ROLE));
    role(
        postgres,
        ORG_ADMIN_ROLE,
        "조직 관리자",
        "조직",
        "P-VIEW-META,P-MEMBER-WRITE,P-ACCOUNT-ISSUE,P-ACCOUNT-LINK,P-PROJECT,P-GRANT",
        "P-VIEW-META,P-VIEW-CONTENT,P-REQ,P-PROJECT,P-GRANT,P-CHANGE-PROPOSE,P-BASELINE-CHANGE");
    role(
        postgres,
        PROJECT_ADMIN_ROLE,
        "프로젝트 관리자",
        "프로젝트",
        "P-VIEW-CONTENT,P-PROJECT,P-GRANT,P-REQ,P-CHANGE-PROPOSE,P-BASELINE-CHANGE,P-BASELINE-REJECT",
        "P-VIEW-CONTENT,P-REQ,P-CHANGE-PROPOSE");
    role(
        postgres,
        PROJECT_MEMBER_ROLE,
        "프로젝트 구성원",
        "프로젝트",
        "P-VIEW-CONTENT,P-REQ,P-CHANGE-PROPOSE",
        "");
  }

  /** 제품 기본 역할 하나(일반) — 허용 행위와 남에게 줄 수 있는 행위 */
  private static void role(
      PostgreSQLContainer postgres,
      UUID id,
      String name,
      String scope,
      String allowed,
      String grantable)
      throws SQLException {
    run(
        postgres,
        """
        insert into mlaa.access_role (id, org_id, class, cur_ver) values ('%1$s', null, '일반', 1);
        insert into mlaa.access_role_version (role_id, ver, org_id, name, at, self_widen)
        values ('%1$s', 1, null, '%2$s', now(), '없음');
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        select '%1$s', 1, a, null, '%3$s', '일반', '일반'
        from unnest(string_to_array('%4$s', ',')) as a where a <> '';
        insert into mlaa.role_grantable_action (role_id, ver, action_id, org_id, scope)
        select '%1$s', 1, a, null, '%3$s' from unnest(string_to_array('%5$s', ',')) as a where a <> '';
        """
            .formatted(id, name, scope, allowed, grantable));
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
