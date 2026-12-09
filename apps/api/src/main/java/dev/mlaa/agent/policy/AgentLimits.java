package dev.mlaa.agent.policy;

import dev.mlaa.foundation.audit.toolcall.ToolCallLog;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.stereotype.Component;

/**
 * 호출 한도 — 창 안의 횟수는 접근 기록에서 세고(앱 메모리에 두지 않는다), 동시 실행 수만 이 서버의 메모리에서 센다.
 *
 * <p>사람의 요청은 여기를 지나지 않는다.
 */
@Component
public class AgentLimits {

  private final AgentProperties properties;
  private final ToolCallLog log;
  private final Clock clock;
  private final ConcurrentHashMap<UUID, AtomicInteger> running = new ConcurrentHashMap<>();
  private final AtomicInteger runningTotal = new AtomicInteger();

  AgentLimits(AgentProperties properties, ToolCallLog log, Clock clock) {
    this.properties = properties;
    this.log = log;
    this.clock = clock;
  }

  /** 동시 실행 자리를 잡는다 — 모자라면 기다리지 않고 거절한다. 잡았으면 {@link #release}로 돌려준다 */
  public void acquire(UUID connectionId) {
    if (runningTotal.incrementAndGet() > properties.concurrentTotal()) {
      runningTotal.decrementAndGet();
      throw busy("서버가 처리 중인 호출이 많습니다");
    }
    AtomicInteger mine = running.computeIfAbsent(connectionId, id -> new AtomicInteger());
    if (mine.incrementAndGet() > properties.concurrentPerConnection()) {
      mine.decrementAndGet();
      runningTotal.decrementAndGet();
      throw busy("이 연결이 동시에 부를 수 있는 호출 수에 닿았습니다");
    }
  }

  /** 잡은 자리를 돌려준다 */
  public void release(UUID connectionId) {
    AtomicInteger mine = running.get(connectionId);
    if (mine != null && mine.decrementAndGet() <= 0) {
      running.remove(connectionId, mine);
    }
    runningTotal.decrementAndGet();
  }

  /**
   * 창 안의 호출 수가 한도 안인지 본다 — 이 호출을 더해도 넘지 않아야 한다. 넘으면 거절한다.
   *
   * @param heavy 이 호출이 무거운 도구인가(연결별 무거운 호출 한도도 본다)
   * @param heavyTools 무거운 도구의 이름들 — 지난 호출 가운데 무거운 것을 알아보는 데 쓴다
   * @return 이 호출을 센 뒤 연결에 남는 호출 수
   */
  public int check(UUID organizationId, UUID connectionId, boolean heavy, Set<String> heavyTools) {
    Instant now = clock.instant();
    Instant since = now.minus(properties.window());
    List<ToolCallLog.Call> calls = log.since(organizationId, since);
    List<ToolCallLog.Call> mine =
        calls.stream().filter(c -> c.connectionId().equals(connectionId)).toList();
    over(mine, properties.perConnection(), now, "이 연결의 호출이 분당 한도에 닿았습니다");
    over(calls, properties.perOrganization(), now, "조직 전체의 호출이 분당 한도에 닿았습니다");
    if (heavy) {
      List<ToolCallLog.Call> heavyCalls =
          mine.stream().filter(c -> heavyTools.contains(c.tool())).toList();
      over(heavyCalls, properties.heavyPerConnection(), now, "무거운 도구의 호출이 분당 한도에 닿았습니다");
    }
    return properties.perConnection() - mine.size() - 1;
  }

  private void over(List<ToolCallLog.Call> calls, int limit, Instant now, String detail) {
    if (calls.size() < limit) {
      return;
    }
    // 창에서 가장 오래된 호출이 빠지면 한 칸이 난다 — 넘친 만큼 오래된 것부터 빠져야 한다
    int index = calls.size() - limit;
    Instant frees = calls.get(index).at().plus(properties.window());
    Duration wait = Duration.between(now, frees);
    throw new AgentRejection(detail, wait.isNegative() ? Duration.ofSeconds(1) : wait, 0);
  }

  private AgentRejection busy(String detail) {
    return new AgentRejection(detail, properties.busyRetryAfter(), 0);
  }
}
