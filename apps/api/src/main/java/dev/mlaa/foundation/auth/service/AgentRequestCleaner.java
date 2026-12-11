package dev.mlaa.foundation.auth.service;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** 쓰지 않고 기한이 지난 인가 요청을 5분마다 지운다(쓴 요청은 쓴 자리에서 이미 지움) */
@Configuration
@EnableScheduling
class AgentRequestCleaner {

  private final AgentGrantService grants;

  AgentRequestCleaner(AgentGrantService grants) {
    this.grants = grants;
  }

  @Scheduled(initialDelayString = "PT5M", fixedDelayString = "PT5M")
  void purge() {
    grants.purgeExpiredRequests();
  }
}
