package dev.mlaa.global.testing;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 로컬 실행의 씨앗 — 가입과 로그인이 돌려면 있어야 하는 바탕 자료를 서버가 뜬 뒤 한 번 넣는다.
 *
 * <p>고지 문서 둘의 첫 버전, 로그인 전 행위, 제품 기본 주인 역할, 가입 문 = 열림. 앱 계정은 이 자료를 넣지 못하므로 개발용 컨테이너의 관리자 계정으로 넣는다.
 * 로컬 실행에만 쓴다(시험은 시험마다 자기 씨앗을 넣는다).
 */
@TestConfiguration(proxyBeanMethods = false)
public class LocalSeed {

  private static final Logger log = LoggerFactory.getLogger(LocalSeed.class);

  @Bean
  ApplicationRunner seedLocalData(PostgreSQLContainer postgres) {
    return args -> {
      Seeds.signupBase(postgres);
      Seeds.gate(postgres, "열림");
      log.info("로컬 씨앗을 넣었다 — 가입 문 열림 · 고지 문서 둘 · 제품 기본 주인 역할");
    };
  }
}
