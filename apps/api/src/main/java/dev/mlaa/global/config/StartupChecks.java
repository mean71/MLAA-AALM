package dev.mlaa.global.config;

import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * 시동 검사 — 설정만으로(DB에 붙기 전에) 볼 수 있는 것. 어긋난 것을 모두 모아 돌려준다.
 *
 * <p>틀린 환경으로 DB에 한 번도 붙지 않게 하려는 검사다. 줄마다의 근거는 설정 값 목록의 「없으면」 칸이다.
 */
public final class StartupChecks {

  static final Set<String> ENVIRONMENTS = Set.of("local", "test", "prod");
  static final Set<String> MAIL_MODES = Set.of("log", "ses");
  private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

  private final Function<String, @Nullable String> property;
  private final Function<String, @Nullable String> variable;
  private final List<String> found = new ArrayList<>();

  private StartupChecks(
      Function<String, @Nullable String> property, Function<String, @Nullable String> variable) {
    this.property = property;
    this.variable = variable;
  }

  /**
   * 어긋난 것 목록을 돌려준다. 비어 있으면 통과다.
   *
   * @param property 설정 값 읽기(없으면 null)
   * @param variable 환경변수 읽기(없으면 null)
   * @param activeProfiles 켜진 프로필
   */
  public static List<String> violations(
      Function<String, @Nullable String> property,
      Function<String, @Nullable String> variable,
      List<String> activeProfiles) {
    StartupChecks checks = new StartupChecks(property, variable);
    checks.run(activeProfiles);
    return List.copyOf(checks.found);
  }

  private void run(List<String> activeProfiles) {
    String env = text("MK1_ENV");
    if (!ENVIRONMENTS.contains(env)) {
      found.add("MK1_ENV는 local · test · prod 가운데 하나여야 한다(지금: '" + env + "')");
      return;
    }
    if (!activeProfiles.equals(List.of(env))) {
      found.add("켜진 프로필 " + activeProfiles + "이 MK1_ENV '" + env + "'와 같아야 한다");
    }
    addresses();
    if (!flag("mlaa.env.marker-check")) {
      found.add("DB 환경 표지 검사(mlaa.env.marker-check)는 끌 수 없다 — true여야 한다");
    }
    mail();
    if (flag("mlaa.storage.enabled") && text("mlaa.storage.bucket").isEmpty()) {
      found.add("파일 기능을 켰으면 mlaa.storage.bucket이 있어야 한다");
    }
    if (!env.equals("local")) {
      deployed(env);
    }
    bootstrap(env);
  }

  /**
   * 설치 명령(한 번 실행) — 명령 이름 · 필수 입력 · 주소 꼴, test에서 메일 허용 목록이 있으면 주소가 그 안. DB에 붙기 전에 막아 잘못된 주소로 첫 관리자가
   * 생기지 않게 한다. 목록이 비었으면(발송 제한 해제 뒤) 모든 주소로 보내므로 보지 않는다. 메시지에 주소 · 이름 값은 싣지 않는다.
   */
  private void bootstrap(String env) {
    String run = text("mlaa.bootstrap.run");
    if (run.isEmpty()) {
      if (flag("mlaa.bootstrap.resend")) {
        found.add("링크 다시 보내기(mlaa.bootstrap.resend)는 설치 명령(mlaa.bootstrap.run)과 함께만 쓴다");
      }
      return;
    }
    if (!run.equals("first-admin")) {
      found.add("설치 명령(mlaa.bootstrap.run)은 first-admin만 받는다");
    }
    if (text("mlaa.bootstrap.operator-org-name").isEmpty()
        || text("mlaa.bootstrap.admin-name").isEmpty()) {
      found.add(
          "설치 명령에는 운영 조직 이름 · 첫 관리자 이름(mlaa.bootstrap.operator-org-name · admin-name)이 있어야 한다");
    }
    String email = text("mlaa.bootstrap.admin-email").toLowerCase(Locale.ROOT);
    if (!EMAIL.matcher(email).matches()) {
      found.add("설치 명령에는 첫 관리자 이메일 주소(mlaa.bootstrap.admin-email)가 있어야 한다");
    } else if (env.equals("test")) {
      List<String> allowlist =
          list("mlaa.mail.recipient-allowlist").stream()
              .map(a -> a.toLowerCase(Locale.ROOT))
              .toList();
      if (!allowlist.isEmpty() && !allowlist.contains(email)) {
        found.add("test에서 메일 허용 목록(mlaa.mail.recipient-allowlist)이 있으면 첫 관리자 주소가 그 안에 있어야 한다");
      }
    }
  }

  private void addresses() {
    String base = text("mlaa.http.public-base-url");
    String host = base.isEmpty() ? null : URI.create(base).getHost();
    if (host == null) {
      found.add("mlaa.http.public-base-url이 주소여야 한다");
      return;
    }
    if (!list("mlaa.http.allowed-hosts").contains(host)) {
      found.add("공개 주소의 호스트 '" + host + "'가 mlaa.http.allowed-hosts에 있어야 한다");
    }
    if (!text("mlaa.auth.rp-id").equals(host)) {
      found.add("mlaa.auth.rp-id가 공개 주소의 호스트 '" + host + "'와 같아야 한다");
    }
    if (!list("mlaa.auth.allowed-origins").equals(List.of(base))) {
      found.add("mlaa.auth.allowed-origins는 공개 주소 하나여야 한다");
    }
  }

  /** 메일 보내는 방식은 둘 가운데 하나 — 아니면 발송기가 하나도 뜨지 않는다. 실제로 보내면 보내는 주소가 있어야 한다(설정 값 목록 S-40 · S-41) */
  private void mail() {
    String mode = text("mlaa.mail.mode");
    if (!MAIL_MODES.contains(mode)) {
      found.add("mlaa.mail.mode는 log · ses 가운데 하나여야 한다(지금: '" + mode + "')");
    }
    if (mode.equals("ses") && text("mlaa.mail.from-address").isEmpty()) {
      found.add("메일을 실제로 보내면(ses) mlaa.mail.from-address가 있어야 한다");
    }
  }

  /** test · prod에서만 보는 것 — 개발용 설정이 배포 환경에 들어오지 않게 */
  private void deployed(String env) {
    if (!text("mlaa.aws.endpoint-override").isEmpty()) {
      found.add(env + "에서는 mlaa.aws.endpoint-override(대역 주소)가 없어야 한다");
    }
    if (!text("mlaa.aws.credentials-mode").equals("default-chain")) {
      found.add(env + "에서는 mlaa.aws.credentials-mode가 default-chain이어야 한다");
    }
    if (variable.apply("AWS_ACCESS_KEY_ID") != null
        || variable.apply("AWS_SECRET_ACCESS_KEY") != null) {
      found.add(env + "에서는 AWS 키 환경변수가 없어야 한다(서버 역할을 쓴다)");
    }
    if (flag("spring.flyway.enabled") || !text("spring.flyway.user").isEmpty()) {
      found.add(env + "에서는 앱이 DB 변경 파일을 적용하지 않는다(spring.flyway.enabled=false, 변경 파일용 계정 없음)");
    }
    if (!text("spring.datasource.username").equals("mlaa_app")) {
      found.add(env + "에서는 앱이 앱용 DB 계정(mlaa_app)으로 접속해야 한다");
    }
    if (list("mlaa.http.allowed-hosts").contains("localhost")) {
      found.add(env + "에서는 허용 호스트에 localhost가 없어야 한다");
    }
    if (!flag("mlaa.session.cookie-secure")
        || !text("mlaa.session.cookie-name").startsWith("__Host-")) {
      found.add(env + "에서는 세션 쿠키가 보안 속성과 __Host- 접두를 가져야 한다");
    }
    if (!text("mlaa.mail.mode").equals("ses")) {
      found.add(env + "에서는 mlaa.mail.mode가 ses여야 한다");
    }
    if (!list("management.endpoints.web.exposure.include").equals(List.of("health"))) {
      found.add(env + "에서는 관측 입구가 health 하나여야 한다");
    }
    String serviceVersion = text("mlaa.operator.report.service-version");
    if (serviceVersion.isEmpty() || serviceVersion.equals("dev")) {
      found.add(
          env
              + "에서는 문제 보고에 붙는 서비스 버전(mlaa.operator.report.service-version)이 이 배포의 값이어야 한다"
              + " — 개발용 기본값 dev로는 띄우지 않는다");
    }
    if (env.equals("prod") && flag("mlaa.seed.enabled")) {
      found.add("prod에서는 시험 자료(mlaa.seed.enabled)를 켤 수 없다");
    }
  }

  private String text(String key) {
    String value = property.apply(key);
    return value == null ? "" : value.strip();
  }

  private boolean flag(String key) {
    return text(key).equals("true");
  }

  private List<String> list(String key) {
    return Arrays.stream(text(key).split(","))
        .map(String::strip)
        .filter(s -> !s.isEmpty())
        .toList();
  }
}
