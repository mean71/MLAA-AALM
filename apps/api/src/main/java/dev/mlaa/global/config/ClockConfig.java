package dev.mlaa.global.config;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** 시각의 원천 하나 — 업무 코드는 시각을 여기서만 받는다(시험이 시각을 바꿔 끼울 수 있게). */
@Configuration(proxyBeanMethods = false)
public class ClockConfig {

  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }
}
