package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.auth.config.LoginLimitProperties;
import dev.mlaa.foundation.auth.mapper.AgentGrantMapper;
import dev.mlaa.global.common.CodeHasher;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 로그인 시작(패스키 도전값 발급) 요청의 출발지 한도 — 계정을 묻지 않는 입구라 출발지로만 센다.
 *
 * <p>가입 인증번호 한도와 같은 셈 표를 쓰고 창은 1분이다. 출발지 값은 저장하지 않고 서버 비밀을 섞은 해시로만 센다. 거절된 요청도 센다.
 */
@Service
public class LoginStartLimiter {

  private static final Logger LOG = LoggerFactory.getLogger(LoginStartLimiter.class);
  private static final String BUCKET = "로그인 시작(출발지)";

  private final AgentGrantMapper counters;
  private final CodeHasher hasher;
  private final LoginLimitProperties limits;
  private final Clock clock;

  LoginStartLimiter(
      AgentGrantMapper counters, CodeHasher hasher, LoginLimitProperties limits, Clock clock) {
    this.counters = counters;
    this.hasher = hasher;
    this.limits = limits;
    this.clock = clock;
  }

  /**
   * 이 출발지의 이번 요청을 세고, 한도 안이면 0을, 넘었으면 다시 할 수 있을 때까지 남은 초(1 이상)를 돌려준다.
   *
   * @param source 요청이 온 주소 — 믿는 앞단이 넣은 값
   */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public long waitSeconds(String source) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    OffsetDateTime window = now.truncatedTo(ChronoUnit.MINUTES);
    int hits = counters.hit(BUCKET, hasher.keyed("rate-source", source), window);
    if (hits <= limits.startsPerSource()) {
      return 0;
    }
    if (hits == limits.startsPerSource() + 1) {
      // 창마다 한 번만 남긴다 — 출발지 값은 적지 않는다
      LOG.warn("로그인 시작 요청이 출발지 한도({})를 넘었다", limits.startsPerSource());
    }
    return Math.max(1, Duration.between(now, window.plusMinutes(1)).toSeconds());
  }
}
