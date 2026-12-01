package dev.mlaa.admin.operator.domain;

import java.util.Locale;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * 설치 명령의 입력 — 실행 때 설정으로만 받는다(저장소에 두지 않음). 비밀값은 없다.
 *
 * @param organizationName 운영 조직 이름
 * @param adminName 첫 서비스 관리자 표시 이름
 * @param adminEmail 첫 서비스 관리자 주소 — 첫 접속 링크가 가는 곳
 * @param resend 첫 관리자 대기일 때 링크를 다시 보낼지
 */
public record BootstrapRequest(
    String organizationName, String adminName, String adminEmail, boolean resend) {

  private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

  public BootstrapRequest {
    organizationName = organizationName.strip();
    adminName = adminName.strip();
    adminEmail = adminEmail.strip().toLowerCase(Locale.ROOT);
  }

  /** 입력이 맞지 않으면 그 까닭(값은 싣지 않음), 맞으면 null */
  public @Nullable String problem() {
    if (organizationName.isEmpty() || organizationName.length() > 200) {
      return "운영 조직 이름은 1 ~ 200자여야 한다";
    }
    if (adminName.isEmpty() || adminName.length() > 200) {
      return "첫 관리자 이름은 1 ~ 200자여야 한다";
    }
    if (adminEmail.length() > 254 || !EMAIL.matcher(adminEmail).matches()) {
      return "첫 관리자 주소가 이메일 주소가 아니다";
    }
    return null;
  }

  /** 결과 줄에 싣는 가린 주소 — 첫 글자와 도메인만 */
  public String maskedEmail() {
    int at = adminEmail.indexOf('@');
    return adminEmail.charAt(0) + "**" + adminEmail.substring(at);
  }
}
