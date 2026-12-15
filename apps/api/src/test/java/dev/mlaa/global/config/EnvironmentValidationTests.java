package dev.mlaa.global.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;

/**
 * 시동 검사 — 저장소의 환경 파일 셋이 그대로 통과하는지, 값 하나가 빠지거나 틀리면 잡는지.
 *
 * <p>환경 파일(application-*.yaml)을 실제로 읽어 검사에 넣는다. 배포 때 밖에서 주는 값(계정 ID · 메일 허용 목록)만 시험이 채운다.
 */
class EnvironmentValidationTests {

  private static final Map<String, String> NO_VARIABLES = Map.of();

  /** 공통 파일 + 그 환경 파일 + 덮어쓸 값으로 설정을 읽는다 */
  private static StandardEnvironment load(String env, Map<String, String> overrides)
      throws IOException {
    StandardEnvironment environment = new StandardEnvironment();
    environment
        .getPropertySources()
        .remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
    environment
        .getPropertySources()
        .remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
    Map<String, Object> given = new HashMap<>();
    given.put("MK1_ENV", env);
    given.put("MLAA_AWS_ACCOUNT_ID", "000000000000");
    given.put("MLAA_MAIL_ALLOWLIST", "someone@example.com");
    given.put("mlaa.operator.report.service-version", "0123456789ab");
    given.putAll(overrides);
    environment.getPropertySources().addFirst(new MapPropertySource("given", given));
    YamlPropertySourceLoader loader = new YamlPropertySourceLoader();
    for (String file : List.of("application-" + env + ".yaml", "application.yaml")) {
      for (PropertySource<?> source : loader.load(file, new ClassPathResource(file))) {
        environment.getPropertySources().addLast(source);
      }
    }
    return environment;
  }

  private static List<String> check(
      String env, Map<String, String> overrides, Map<String, String> variables) throws IOException {
    StandardEnvironment environment = load(env, overrides);
    return StartupChecks.violations(environment::getProperty, variables::get, List.of(env));
  }

  @ParameterizedTest
  @ValueSource(strings = {"local", "test", "prod"})
  void 저장소의_환경_파일은_그대로_통과한다(String env) throws IOException {
    assertThat(check(env, Map.of(), NO_VARIABLES)).isEmpty();
  }

  @Test
  void 환경_이름이_없거나_집합_밖이면_잡는다() throws IOException {
    assertThat(check("local", Map.of("MK1_ENV", ""), NO_VARIABLES)).hasSize(1);
    assertThat(check("local", Map.of("MK1_ENV", "staging"), NO_VARIABLES)).hasSize(1);
  }

  @Test
  void DB_환경_표지_검사를_끄면_잡는다() throws IOException {
    assertThat(check("local", Map.of("mlaa.env.marker-check", "false"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("환경 표지");
  }

  @Test
  void 프로필과_환경_이름이_다르면_잡는다() throws IOException {
    StandardEnvironment environment = load("test", Map.of());

    List<String> found =
        StartupChecks.violations(environment::getProperty, NO_VARIABLES::get, List.of("prod"));

    assertThat(found).singleElement().asString().contains("프로필");
  }

  /** 배포 환경(test · prod)에 개발용 값이 하나 들어오면 그 하나를 잡는다 */
  @ParameterizedTest
  @CsvSource({
    "mlaa.aws.endpoint-override, http://localhost:4566, 대역 주소",
    "mlaa.aws.credentials-mode, static-fake, default-chain",
    "spring.flyway.enabled, true, 변경 파일",
    "spring.flyway.user, mlaa_migrator, 변경 파일",
    "spring.datasource.username, postgres, 앱용 DB 계정",
    "mlaa.session.cookie-secure, false, 세션 쿠키",
    "mlaa.session.cookie-name, mlaa_sid, 세션 쿠키",
    "mlaa.mail.mode, log, mlaa.mail.mode",
    "management.endpoints.web.exposure.include, 'health,info', 관측 입구",
    "mlaa.auth.rp-id, localhost, rp-id",
    "mlaa.auth.allowed-origins, https://elsewhere.example, allowed-origins",
    "mlaa.http.public-base-url, not-an-address, 주소",
  })
  void 배포_환경에_개발용_값이_들어오면_잡는다(String key, String value, String expected) throws IOException {
    for (String env : List.of("test", "prod")) {
      assertThat(check(env, Map.of(key, value), NO_VARIABLES))
          .as(env + " · " + key)
          .singleElement()
          .asString()
          .contains(expected);
    }
  }

  @Test
  void 배포_환경에서_허용_호스트에_localhost가_있으면_잡는다() throws IOException {
    assertThat(
            check("prod", Map.of("MLAA_HTTP_ALLOWED_HOSTS", "kr.mlaa.dev,localhost"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("localhost");
  }

  @Test
  void 공개_주소의_호스트가_허용_호스트에_없으면_잡는다() throws IOException {
    assertThat(check("local", Map.of("MLAA_HTTP_ALLOWED_HOSTS", "elsewhere"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("allowed-hosts");
  }

  @Test
  void 배포_환경에_AWS_키_환경변수가_있으면_잡는다() throws IOException {
    assertThat(check("test", Map.of(), Map.of("AWS_ACCESS_KEY_ID", "x")))
        .singleElement()
        .asString()
        .contains("AWS 키");
  }

  @Test
  void 시험_환경의_메일_허용_목록이_비면_제한_없음으로_통과한다() throws IOException {
    assertThat(check("test", Map.of("MLAA_MAIL_ALLOWLIST", ""), NO_VARIABLES)).isEmpty();
    assertThat(check("test", Map.of("MLAA_MAIL_ALLOWLIST", " , "), NO_VARIABLES)).isEmpty();
  }

  @Test
  void 시험_환경에_허용_목록_값을_주지_않아도_뜬다() throws IOException {
    StandardEnvironment environment = load("test", Map.of());
    Map<String, Object> without = new HashMap<>();
    without.put("MK1_ENV", "test");
    without.put("MLAA_AWS_ACCOUNT_ID", "000000000000");
    without.put("mlaa.operator.report.service-version", "0123456789ab");
    environment.getPropertySources().replace("given", new MapPropertySource("given", without));

    assertThat(environment.getProperty("mlaa.mail.recipient-allowlist")).isEmpty();
    assertThat(environment.getProperty("mlaa.mail.configuration-set")).isEmpty();
    assertThat(
            StartupChecks.violations(environment::getProperty, NO_VARIABLES::get, List.of("test")))
        .isEmpty();
  }

  @Test
  void 메일_방식이_둘_밖이면_잡는다() throws IOException {
    assertThat(check("local", Map.of("mlaa.mail.mode", "smtp"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("log · ses");
  }

  @ParameterizedTest
  @ValueSource(strings = {"local", "test", "prod"})
  void 실제로_보내는데_보내는_주소가_없으면_잡는다(String env) throws IOException {
    assertThat(
            check(
                env, Map.of("mlaa.mail.mode", "ses", "mlaa.mail.from-address", " "), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("from-address");
  }

  @ParameterizedTest
  @CsvSource({"test,dev", "prod,dev", "test,''", "prod,''"})
  void 배포_환경에서_문제_보고의_서비스_버전이_개발용_기본값이면_잡는다(String env, String value)
      throws IOException {
    assertThat(check(env, Map.of("mlaa.operator.report.service-version", value), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("mlaa.operator.report.service-version");
  }

  @Test
  void 개발_PC에서는_서비스_버전의_기본값을_그대로_쓴다() throws IOException {
    assertThat(check("local", Map.of("mlaa.operator.report.service-version", "dev"), NO_VARIABLES))
        .isEmpty();
  }

  @Test
  void 운영에서_시험_자료를_켜면_잡는다() throws IOException {
    assertThat(check("prod", Map.of("mlaa.seed.enabled", "true"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("시험 자료");
  }

  @Test
  void 파일_기능을_켰는데_버킷이_없으면_잡는다() throws IOException {
    assertThat(check("test", Map.of("mlaa.storage.enabled", "true"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("bucket");
  }

  @Test
  void 어긋난_것이_여럿이면_모두_돌려준다() throws IOException {
    assertThat(
            check(
                "prod",
                Map.of("mlaa.seed.enabled", "true", "spring.flyway.enabled", "true"),
                NO_VARIABLES))
        .hasSize(2);
  }

  /** 설치 명령(한 번 실행)에 필요한 값 — 시험 주소는 허용 목록 안 */
  private static Map<String, String> bootstrap(String email) {
    return Map.of(
        "mlaa.bootstrap.run", "first-admin",
        "mlaa.bootstrap.admin-name", "운영 담당",
        "mlaa.bootstrap.admin-email", email);
  }

  @ParameterizedTest
  @ValueSource(strings = {"local", "test", "prod"})
  void 설치_명령의_값이_맞으면_통과한다(String env) throws IOException {
    assertThat(check(env, bootstrap("Someone@example.com"), NO_VARIABLES)).isEmpty();
  }

  @Test
  void 설치_명령의_이름이_다르면_잡는다() throws IOException {
    Map<String, String> given = new HashMap<>(bootstrap("someone@example.com"));
    given.put("mlaa.bootstrap.run", "reset");
    assertThat(check("local", given, NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("first-admin");
  }

  @Test
  void 설치_명령에_이름이나_주소가_없거나_주소_꼴이_아니면_잡는다() throws IOException {
    Map<String, String> noName = new HashMap<>(bootstrap("someone@example.com"));
    noName.put("mlaa.bootstrap.admin-name", " ");
    assertThat(check("local", noName, NO_VARIABLES)).singleElement().asString().contains("이름");
    assertThat(check("local", bootstrap("not-an-address"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("이메일 주소")
        .doesNotContain("not-an-address");
  }

  @Test
  void 시험_환경의_설치_명령은_허용_목록이_있으면_그_밖_주소를_잡는다() throws IOException {
    assertThat(check("test", bootstrap("other@example.com"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("허용 목록")
        .doesNotContain("other@example.com");
    assertThat(check("prod", bootstrap("other@example.com"), NO_VARIABLES)).isEmpty();
  }

  @Test
  void 시험_환경의_허용_목록이_비면_설치_명령은_어느_주소든_통과한다() throws IOException {
    Map<String, String> given = new HashMap<>(bootstrap("other@example.com"));
    given.put("MLAA_MAIL_ALLOWLIST", "");

    assertThat(check("test", given, NO_VARIABLES)).isEmpty();
  }

  @Test
  void 다시_보내기는_설치_명령과_함께만_쓴다() throws IOException {
    assertThat(check("local", Map.of("mlaa.bootstrap.resend", "true"), NO_VARIABLES))
        .singleElement()
        .asString()
        .contains("resend");
  }

  @Test
  void 결제_비밀_키는_글로_바꿀_때_가려진다() {
    PaymentProperties payment = new PaymentProperties("demo", "sk-do-not-print");

    assertThat(payment.toString()).doesNotContain("sk-do-not-print").contains("가림");
  }
}
