package dev.mlaa.admin.operator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.MlaaApplication;
import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.domain.BootstrapResult;
import dev.mlaa.admin.operator.domain.BootstrapState;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 첫 서비스 관리자 설치 명령 — 빈 DB에서 운영 조직과 첫 계정들을 한 번 만들고, 다시 돌려도 바뀌지 않고, 첫 관리자가 링크로 첫 접속(이메일 인증 → 패스키)을 마치고
 * 로그인한다.
 *
 * <p>시험마다 DB를 비우고 기준 자료만 되살린다(시험 씨앗은 쓰지 않음 — 가입 문은 닫힘 그대로). 다른 시험과 DB를 나누지 않게 시험 문맥을 따로 둔다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@TestPropertySource(properties = "mlaa.test.context=operator-bootstrap")
class OperatorBootstrapIntegrationTests {

  private static final String EMAIL = "ops@example.test";
  private static final Pattern LINK = Pattern.compile("/activate#(\\S+)");

  @Autowired OperatorBootstrapService bootstrap;
  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  @BeforeEach
  void empty() throws Exception {
    Seeds.reset(postgres);
    outbox.clear();
  }

  private static BootstrapRequest request(String email, boolean resend) {
    return new BootstrapRequest("MLAA 운영", "운영 담당", email, resend);
  }

  private BootstrapResult run() {
    return bootstrap.run(request(EMAIL, false));
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  /** 설치가 만든 줄 수 — 바뀌지 않았는지 비교할 때 */
  private List<Long> rows() throws Exception {
    return List.of(
        count("select count(*) from mlaa.organization"),
        count("select count(*) from mlaa.account"),
        count("select count(*) from mlaa.member"),
        count("select count(*) from mlaa.account_link"),
        count("select count(*) from mlaa.role_grant"),
        count("select count(*) from mlaa.activation_code"),
        count(
            "select count(*) from mlaa.outside_event where kind like '%서비스 관리자%' or kind = '운영 조직 준비'"),
        count("select count(*) from mlaa.audit_log"));
  }

  private String linkCode() {
    List<MailPort.Message> links =
        outbox.messages().stream().filter(m -> m.body().contains("/activate#")).toList();
    assertThat(links).isNotEmpty();
    Matcher matcher = LINK.matcher(links.get(links.size() - 1).body());
    assertThat(matcher.find()).isTrue();
    return matcher.group(1);
  }

  private static void noSecret(BootstrapResult result, String code) {
    assertThat(result.line())
        .doesNotContain("activate#")
        .doesNotContain(code)
        .doesNotContain(EMAIL)
        .doesNotContainPattern("[0-9]{6}");
  }

  @Test
  void 빈_DB에서_운영_조직과_첫_계정들을_한_트랜잭션으로_만들고_링크는_설정_주소로_메일로만_보낸다() throws Exception {
    BootstrapResult result = run();

    assertThat(result.exitCode()).isEqualTo(BootstrapResult.OK);
    assertThat(result.state()).isEqualTo(BootstrapState.WAITING);
    assertThat(result.line()).contains("첫 관리자 대기").contains("o**@example.test");
    assertThat(outbox.messages())
        .singleElement()
        .satisfies(m -> assertThat(m.to()).isEqualTo(EMAIL));
    String code = linkCode();
    noSecret(result, code);

    String op = "'00000000-0000-7000-8000-0000000000f0'";
    assertThat(
            count(
                "select count(*) from mlaa.organization where kind = '운영 조직' and id = "
                    + op
                    + " and name = 'MLAA 운영'"))
        .isEqualTo(1);
    assertThat(
            count("select count(*) from mlaa.account where org_id = " + op + " and kind = '소유자'"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.account where org_id = "
                    + op
                    + " and kind = '서비스 관리자' and issuer_id is null"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.organization o join mlaa.account a on a.id = o.owner_id where o.id = "
                    + op
                    + " and a.kind = '소유자'"))
        .isEqualTo(1);
    // 구성원 하나가 두 계정에 연결
    assertThat(
            count(
                "select count(*) from mlaa.member where org_id = "
                    + op
                    + " and email = '"
                    + EMAIL
                    + "' and email_verified_at is null"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(distinct mem_id) * 10 + count(*) from mlaa.account_link where org_id = "
                    + op))
        .isEqualTo(12);
    // 할당 둘 — 근거 「설치」, 할당자 · 근거 할당 · 승인 없음
    assertThat(
            count(
                "select count(*) from mlaa.role_grant g join mlaa.account a on a.id = g.subject_id"
                    + " where g.basis_kind = '설치' and g.by_id is null and g.basis_grant_id is null and g.approval_id is null"
                    + " and ((a.kind = '소유자' and g.role_class = '주인' and g.scope_kind = '조직')"
                    + "   or (a.kind = '서비스 관리자' and g.role_class = '서비스' and g.scope_kind = '서비스'"
                    + "       and g.role_id = '00000000-0000-7000-8000-0000000000a8'))"))
        .isEqualTo(2);
    // 코드 하나 — 서비스 관리자 연결 · 출처 「연결 발급」 · 발급자 없음 · 기한 3일. 소유자 계정에는 코드 없음
    assertThat(
            count(
                "select count(*) from mlaa.activation_code c join mlaa.account_link l on l.id = c.link_id"
                    + " join mlaa.account a on a.id = l.acc_id where a.kind = '서비스 관리자' and c.origin = '연결 발급'"
                    + " and c.issuer_id is null and c.mail_intent is not null"
                    + " and c.expire between now() + interval '71 hours' and now() + interval '73 hours'"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.activation_code")).isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.activation_code where encode(hash, 'escape') like '%"
                    + code.substring(0, 8)
                    + "%'"))
        .isZero();
    // 정책 · 확인 정책 기본값
    assertThat(count("select count(*) from mlaa.org_policy_version where org_id = " + op))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.approval_confirm_policy where org_id = " + op))
        .isEqualTo(5);
    // 조직 밖 사건 둘 — 서비스 관리자 · 행위 칸 비움, 근거는 설치 명령
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind in ('운영 조직 준비', '첫 서비스 관리자 발급')"
                    + " and op_id is null and action_id is null and basis like '설치 명령 · 환경 local · 판 %'"))
        .isEqualTo(2);
    assertThat(
            count(
                "select count(*) from mlaa.outside_event e join mlaa.activation_code c on c.id = e.ops_event_id"
                    + " where e.kind = '첫 서비스 관리자 발급'"))
        .isEqualTo(1);
    // 운영 조직 감사 한 줄 — 계정 발급 · 계정 비움 · 출처 「서버 상태」
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where org_id = "
                    + op
                    + " and action_id = 'P-ACCOUNT-ISSUE' and acc_id is null and origin = '서버 상태' and decision = '허용'"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.audit_log")).isEqualTo(1);
    // 가입 문은 그대로 닫힘
    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("닫힘"));
  }

  @Test
  void 다시_돌리면_바뀌는_것이_없고_메일도_가지_않는다() throws Exception {
    run();
    List<Long> before = rows();
    outbox.clear();

    BootstrapResult again = run();

    assertThat(again.exitCode()).isEqualTo(BootstrapResult.OK);
    assertThat(again.state()).isEqualTo(BootstrapState.WAITING);
    assertThat(again.line()).contains("바꾼 것 없음").contains("링크 기한");
    assertThat(rows()).isEqualTo(before);
    assertThat(outbox.messages()).isEmpty();
  }

  @Test
  void 대기일_때_다시_보내기는_쓰지_않은_코드를_거두고_새_링크를_보낸다() throws Exception {
    run();
    String first = linkCode();
    outbox.clear();

    BootstrapResult resent = bootstrap.run(request(EMAIL, true));

    assertThat(resent.exitCode()).isEqualTo(BootstrapResult.OK);
    String second = linkCode();
    assertThat(second).isNotEqualTo(first);
    noSecret(resent, second);
    assertThat(count("select count(*) from mlaa.activation_code where revoked_at is not null"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.activation_code where revoked_at is null and used_at is null and issuer_id is null"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '첫 서비스 관리자 링크 다시 보냄' and action_id is null and ops_event_id is not null"))
        .isEqualTo(1);
    // 거둔 링크로는 첫 접속 화면이 열리지 않는다
    PasskeyFlows flows = flows();
    mvc.perform(
            flows.write("/api/v1/auth/activation/check", "{\"activation_code\":\"" + first + "\"}"))
        .andExpect(jsonPath("$.valid").value(false));
  }

  private PasskeyFlows flows() {
    return new PasskeyFlows(
        mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
  }

  @Test
  void 첫_관리자가_링크로_이메일_인증과_패스키_등록을_마치고_로그인하면_설치가_끝난다() throws Exception {
    run();
    String code = linkCode();
    PasskeyFlows flows = flows();

    mvc.perform(
            flows.write("/api/v1/auth/activation/check", "{\"activation_code\":\"" + code + "\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.valid").value(true))
        .andExpect(jsonPath("$.account_kind").value("서비스 관리자"))
        .andExpect(jsonPath("$.email_verified").value(false));
    flows.verifyEmailForActivation(code);
    assertThat(outbox.messages().get(0).to()).isEqualTo(EMAIL);
    Cookie admin = flows.login(flows.registerPasskey(code));

    mvc.perform(get("/api/v1/me").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("서비스 관리자"))
        .andExpect(jsonPath("$.org_name").value("MLAA 운영"));
    assertThat(count("select admin_passkeys from mlaa.operator_state()")).isEqualTo(1);
    // 쓴 링크는 더 열리지 않는다
    mvc.perform(
            flows.write("/api/v1/auth/activation/check", "{\"activation_code\":\"" + code + "\"}"))
        .andExpect(jsonPath("$.valid").value(false));

    List<Long> before = rows();
    outbox.clear();
    BootstrapResult done = run();
    assertThat(done.exitCode()).isEqualTo(BootstrapResult.OK);
    assertThat(done.state()).isEqualTo(BootstrapState.DONE);
    assertThat(done.line()).contains("설치 끝").contains("바꾼 것 없음");

    BootstrapResult refused = bootstrap.run(request(EMAIL, true));
    assertThat(refused.exitCode()).isEqualTo(BootstrapResult.STOPPED);
    assertThat(refused.line()).contains("멈춤").contains("패스키");
    assertThat(rows()).isEqualTo(before);
    assertThat(outbox.messages()).isEmpty();
  }

  @Test
  void 커밋_뒤_메일이_실패하면_종료_코드_2이고_대기로_남아_다시_보내기로_회복한다() throws Exception {
    outbox.failWith(new IllegalStateException("보내지 못함"));

    BootstrapResult failed = run();

    assertThat(failed.exitCode()).isEqualTo(BootstrapResult.MAIL_FAILED);
    assertThat(failed.state()).isEqualTo(BootstrapState.WAITING);
    assertThat(failed.line()).contains("메일을 보내지 못함").contains("다시 보내기");
    assertThat(count("select count(*) from mlaa.organization where kind = '운영 조직'")).isEqualTo(1);

    outbox.clear();
    BootstrapResult resent = bootstrap.run(request(EMAIL, true));
    assertThat(resent.exitCode()).isEqualTo(BootstrapResult.OK);
    assertThat(linkCode()).isNotBlank();
  }

  @Test
  void 설정_주소가_저장된_주소와_다르면_멈추고_바꾸지_않는다() throws Exception {
    run();
    List<Long> before = rows();
    outbox.clear();

    BootstrapResult other = bootstrap.run(request("someone@example.test", true));

    assertThat(other.exitCode()).isEqualTo(BootstrapResult.STOPPED);
    assertThat(other.line()).contains("주소가 저장된 주소와 다르다").doesNotContain("someone");
    assertThat(rows()).isEqualTo(before);
    assertThat(outbox.messages()).isEmpty();
  }

  @Test
  void 입력이_맞지_않으면_DB에_닿기_전에_멈춘다() throws Exception {
    for (BootstrapRequest wrong :
        List.of(
            new BootstrapRequest("MLAA 운영", "운영 담당", "not-an-address", false),
            new BootstrapRequest("MLAA 운영", " ", EMAIL, false),
            new BootstrapRequest("", "운영 담당", EMAIL, false))) {
      BootstrapResult result = bootstrap.run(wrong);
      assertThat(result.exitCode()).isEqualTo(BootstrapResult.STOPPED);
      assertThat(result.line()).contains("멈춤").doesNotContain("not-an-address");
    }
    assertThat(count("select count(*) from mlaa.organization")).isZero();
    assertThat(outbox.messages()).isEmpty();
  }

  @Test
  void 고객_조직이_이미_있는_DB에서도_설치하고_고객_조직은_건드리지_않는다() throws Exception {
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows().ownerSession("owner@example.test", "먼저 가입한 조직");
    String customer =
        "select count(*) from mlaa.organization o join mlaa.account a on a.org_id = o.id"
            + " join mlaa.role_grant g on g.org_id = o.id where o.kind = '고객 조직'";
    long customerRows = count(customer);
    outbox.clear();

    BootstrapResult result = run();

    assertThat(result.exitCode()).isEqualTo(BootstrapResult.OK);
    assertThat(count("select count(*) from mlaa.organization where kind = '고객 조직'")).isEqualTo(1);
    assertThat(count(customer)).isEqualTo(customerRows);
    assertThat(
            count(
                "select count(*) from mlaa.role_grant where basis_kind = '설치' and org_id <> '00000000-0000-7000-8000-0000000000f0'"))
        .isZero();
    assertThat(count("select mlaa.customer_org_count_except(array[]::uuid[])")).isEqualTo(1);
  }

  @Test
  void 함께_돌린_두_실행은_하나만_만들고_다른_하나는_대기를_본다() throws Exception {
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Callable<BootstrapResult> task = this::run;
      List<Future<BootstrapResult>> both = pool.invokeAll(List.of(task, task));
      List<String> lines =
          both.stream()
              .map(f -> {
                try {
                  return f.get().line();
                } catch (Exception e) {
                  throw new IllegalStateException(e);
                }
              })
              .toList();
      assertThat(lines).anyMatch(l -> l.contains("만듦")).anyMatch(l -> l.contains("바꾼 것 없음"));
    } finally {
      pool.shutdownNow();
    }
    assertThat(count("select count(*) from mlaa.organization where kind = '운영 조직'")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.account where kind = '서비스 관리자'")).isEqualTo(1);
    assertThat(outbox.messages()).hasSize(1);
  }

  /** 실행 파일과 같은 길 — 명령 설정으로 앱을 한 번 띄우면 설치하고 종료 코드를 낸다. 웹 포트는 열지 않는다 */
  private ConfigurableApplicationContext command() {
    return new SpringApplicationBuilder(MlaaApplication.class)
        .properties(
            "spring.datasource.url=" + postgres.getJdbcUrl(),
            "spring.datasource.username=" + DbAccounts.APP,
            "spring.datasource.password=" + DbAccounts.password(postgres),
            "spring.flyway.user=" + DbAccounts.MIGRATOR,
            "spring.flyway.password=" + DbAccounts.password(postgres),
            "mlaa.bootstrap.run=first-admin",
            "mlaa.bootstrap.admin-name=운영 담당",
            "mlaa.bootstrap.admin-email=" + EMAIL)
        .run();
  }

  @Test
  void 실행_파일의_명령_모드는_웹_포트_없이_설치하고_종료_코드_0으로_끝난다() throws Exception {
    try (ConfigurableApplicationContext context = command()) {
      assertThat(context.getEnvironment().getProperty("server.port")).isEqualTo("-1");
      assertThat(SpringApplication.exit(context)).isZero();
    }
    assertThat(count("select count(*) from mlaa.organization where kind = '운영 조직'")).isEqualTo(1);
  }

  @Test
  void DB_환경_표지가_다르면_명령이_돌지_않고_아무것도_쓰지_않는다() throws Exception {
    Seeds.run(postgres, "update mlaa.env_marker set env = 'test', account_id = '000000000000'");
    try {
      assertThatThrownBy(this::command).hasStackTraceContaining("환경 표지");
      assertThat(count("select count(*) from mlaa.organization")).isZero();
    } finally {
      Seeds.run(postgres, "update mlaa.env_marker set env = 'local', account_id = 'local'");
    }
  }
}
