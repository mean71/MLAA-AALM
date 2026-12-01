package dev.mlaa.admin.operator.bootstrap;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 첫 서비스 관리자 설치 명령의 설정 — 실행 때만 준다.
 *
 * @param run 명령 — `first-admin`이면 이 실행은 설치 명령 한 번이다(웹을 띄우지 않고 끝나면 종료 코드로 끝남)
 * @param resend 첫 관리자 대기일 때 링크를 다시 보낼지
 * @param operatorOrgName 운영 조직 이름(공개 설정)
 * @param adminName 첫 관리자 표시 이름(개인정보 — 실행 때 설정 · 저장소에 두지 않음)
 * @param adminEmail 첫 관리자 주소(개인정보 — 실행 때 설정 · 저장소에 두지 않음)
 */
@ConfigurationProperties("mlaa.bootstrap")
public record BootstrapProperties(
    @Nullable String run,
    boolean resend,
    @Nullable String operatorOrgName,
    @Nullable String adminName,
    @Nullable String adminEmail) {

  /** 명령 이름 */
  public static final String FIRST_ADMIN = "first-admin";

  BootstrapRequest request() {
    return new BootstrapRequest(
        operatorOrgName == null ? "" : operatorOrgName,
        adminName == null ? "" : adminName,
        adminEmail == null ? "" : adminEmail,
        resend);
  }
}
