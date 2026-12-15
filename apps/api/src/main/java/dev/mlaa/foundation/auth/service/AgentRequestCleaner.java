package dev.mlaa.foundation.auth.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** 쓰지 않고 기한이 지난 인가 요청을 5분마다 지운다(쓴 요청은 쓴 자리에서 이미 지움) */
@Configuration
@EnableScheduling
class AgentRequestCleaner {

  private static final Logger log = LoggerFactory.getLogger(AgentRequestCleaner.class);

  private final AgentGrantService grants;

  AgentRequestCleaner(AgentGrantService grants) {
    this.grants = grants;
  }

  @Scheduled(initialDelayString = "PT5M", fixedDelayString = "PT5M")
  void purge() {
    int purged = grants.purgeExpiredRequests();
    if (purged > 0) {
      log.info("기한이 지난 인가 요청을 지움 — {}건", purged);
    }
  }
}
