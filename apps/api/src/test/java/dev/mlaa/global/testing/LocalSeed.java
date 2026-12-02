package dev.mlaa.global.testing;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.domain.BootstrapResult;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 로컬 실행의 씨앗 — 서버가 뜬 뒤 가입 문을 열고 하루 가입 상한 · 인증번호 하루 상한을 넉넉히 하고, 첫 서비스 관리자 설치를 한 번 돌린다.
 *
 * <p>제품 기준 자료(행위 목록 · 제품 기본 역할 · 고지 문서 첫 판 · 가입 문 닫힘)는 변경 파일이 이미 넣었다. 앱 계정은 운영 제어를 바꾸지 못하므로 개발용
 * 컨테이너의 관리자 계정으로 바꾼다. 설치는 배포 단계와 같은 서비스를 부른다 — 첫 관리자(로컬 가짜 주소)의 첫 접속 링크는 보낸 메일 보기와 서버 로그의 「메일(보내지
 * 않음)」 줄에 있다. 로컬 실행에만 쓴다(시험은 시험마다 자기 씨앗을 넣는다).
 */
@TestConfiguration(proxyBeanMethods = false)
public class LocalSeed {

  /** 로컬 첫 관리자 — 지어낸 사람 · 예약 도메인 주소 */
  public static final String ADMIN_NAME = "운영 담당";

  public static final String ADMIN_EMAIL = "ops@mlaa.test";

  private static final Logger log = LoggerFactory.getLogger(LocalSeed.class);

  @Bean
  ApplicationRunner seedLocalData(
      PostgreSQLContainer postgres,
      OperatorBootstrapService bootstrap,
      @Value("${mlaa.bootstrap.operator-org-name}") String operatorName) {
    return args -> {
      Seeds.signupBase(postgres);
      Seeds.gate(postgres, "열림");
      log.info("로컬 씨앗을 넣었다 — 가입 문 열림 · 하루 가입 상한 1000 · 인증번호 하루 상한 1000");
      BootstrapResult installed =
          bootstrap.run(new BootstrapRequest(operatorName, ADMIN_NAME, ADMIN_EMAIL, false));
      log.info("로컬 씨앗 — {}", installed.line());
    };
  }
}
