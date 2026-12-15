package dev.mlaa.agent.policy;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 에이전트 호출의 한도 설정 — 값은 설정 파일에서 정한다.
 *
 * @param window 호출을 세는 창의 길이
 * @param perConnection 창 안에서 연결 하나가 부를 수 있는 횟수
 * @param perOrganization 창 안에서 조직 전체가 부를 수 있는 횟수
 * @param heavyPerConnection 창 안에서 연결 하나가 무거운 도구(목록 · 검색 · 문서)를 부를 수 있는 횟수
 * @param concurrentPerConnection 연결 하나가 동시에 돌릴 수 있는 호출 수
 * @param concurrentTotal 서버 전체가 에이전트 호출을 동시에 돌릴 수 있는 수
 * @param busyRetryAfter 동시 상한에 닿았을 때 다시 해 보라고 알리는 시간
 * @param statementTimeout 도구 호출이 DB에서 문 하나를 돌릴 수 있는 시간 — 넘으면 DB가 멈추고 호출은 실패로 끝난다
 */
@ConfigurationProperties("mlaa.agent")
public record AgentProperties(
    Duration window,
    int perConnection,
    int perOrganization,
    int heavyPerConnection,
    int concurrentPerConnection,
    int concurrentTotal,
    Duration busyRetryAfter,
    Duration statementTimeout) {

  public AgentProperties {
    window = window == null ? Duration.ofMinutes(1) : window;
    busyRetryAfter = busyRetryAfter == null ? Duration.ofSeconds(1) : busyRetryAfter;
    statementTimeout =
        statementTimeout == null || statementTimeout.isZero() || statementTimeout.isNegative()
            ? Duration.ofSeconds(5)
            : statementTimeout;
    perConnection = perConnection <= 0 ? 60 : perConnection;
    perOrganization = perOrganization <= 0 ? 120 : perOrganization;
    heavyPerConnection = heavyPerConnection <= 0 ? 6 : heavyPerConnection;
    concurrentPerConnection = concurrentPerConnection <= 0 ? 2 : concurrentPerConnection;
    concurrentTotal = concurrentTotal <= 0 ? 5 : concurrentTotal;
  }
}
