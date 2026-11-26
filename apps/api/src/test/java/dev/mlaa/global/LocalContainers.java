package dev.mlaa.global;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 시험과 로컬 실행이 함께 쓰는 컨테이너 — 운영과 같은 PostgreSQL 18. 접속 정보는 앱에 자동으로 이어진다. */
@TestConfiguration(proxyBeanMethods = false)
public class LocalContainers {

  @Bean
  @ServiceConnection
  PostgreSQLContainer postgres() {
    return new PostgreSQLContainer("postgres:18.6");
  }
}
