package dev.mlaa.agent.policy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.foundation.audit.toolcall.ToolCallLog;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

/** 호출 한도 — 창 안의 횟수는 접근 기록에서 세고, 동시 실행 상한은 설정이 정한다. */
class AgentLimitsTests {

  private static final Instant NOW = Instant.parse("2026-12-09T03:00:00Z");
  private static final UUID ORG = UUID.randomUUID();
  private static final UUID A = UUID.randomUUID();
  private static final UUID B = UUID.randomUUID();
  private static final Set<String> HEAVY = Set.of("list_records");

  /** 접근 기록 대역 — 창 안의 호출만 준다 */
  private static final class Log implements ToolCallLog {
    final List<Call> calls = new ArrayList<>();
    int reads;

    @Override
    public void write(Entry entry) {}

    @Override
    public List<Call> since(UUID organizationId, Instant since) {
      reads++;
      return calls.stream().filter(c -> c.at().isAfter(since)).toList();
    }

    @Override
    public void denied(
        CurrentAccount current,
        String actionId,
        @Nullable UUID targetId,
        Refusal refusal,
        @Nullable Integer sourceVersion) {}

    void add(UUID connection, String tool, int secondsAgo) {
      calls.add(new Call(connection, tool, NOW.minusSeconds(secondsAgo)));
    }
  }

  private static AgentLimits limits(Log log, AgentProperties properties) {
    return new AgentLimits(properties, log, Clock.fixed(NOW, ZoneOffset.UTC));
  }

  private static AgentProperties props(
      int perConnection, int perOrg, int heavy, int cPer, int cTotal) {
    return new AgentProperties(
        Duration.ofMinutes(1),
        perConnection,
        perOrg,
        heavy,
        cPer,
        cTotal,
        Duration.ofSeconds(1),
        Duration.ofSeconds(5));
  }

  @Test
  void 연결별_한도_안이면_지나고_남은_수를_알린다() {
    Log log = new Log();
    log.add(A, "read_record", 10);
    AgentLimits limits = limits(log, props(3, 100, 6, 2, 5));

    assertThat(limits.check(ORG, A, false, HEAVY)).isEqualTo(1);
  }

  @Test
  void 연결별_한도에_닿으면_거절하고_가장_오래된_호출이_창을_벗어나는_때를_알린다() {
    Log log = new Log();
    log.add(A, "read_record", 50);
    log.add(A, "read_record", 30);
    log.add(A, "read_record", 5);
    AgentLimits limits = limits(log, props(3, 100, 6, 2, 5));

    assertThatThrownBy(() -> limits.check(ORG, A, false, HEAVY))
        .isInstanceOfSatisfying(
            AgentRejection.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.RATE_LIMITED);
              assertThat(e.retryAfterSeconds()).isEqualTo(10); // 50초 전 호출이 60초 창을 벗어날 때까지
              assertThat(e.remaining()).isZero();
            });
  }

  @Test
  void 다른_연결의_호출은_연결별_한도에_세지_않지만_조직_합계에는_센다() {
    Log log = new Log();
    for (int i = 0; i < 3; i++) {
      log.add(B, "read_record", 5 + i);
    }
    AgentLimits limits = limits(log, props(3, 100, 6, 2, 5));
    assertThat(limits.check(ORG, A, false, HEAVY)).isEqualTo(2);

    AgentLimits tight = limits(log, props(3, 3, 6, 2, 5));
    assertThatThrownBy(() -> tight.check(ORG, A, false, HEAVY)).isInstanceOf(AgentRejection.class);
  }

  @Test
  void 무거운_도구는_연결별_무거운_한도를_더_본다() {
    Log log = new Log();
    log.add(A, "list_records", 20);
    log.add(A, "list_records", 10);
    AgentLimits limits = limits(log, props(60, 100, 2, 2, 5));

    assertThatThrownBy(() -> limits.check(ORG, A, true, HEAVY)).isInstanceOf(AgentRejection.class);
    assertThatCode(() -> limits.check(ORG, A, false, HEAVY)).doesNotThrowAnyException();
  }

  @Test
  void 설정을_바꾸면_한도가_바뀐다() {
    Log log = new Log();
    for (int i = 0; i < 5; i++) {
      log.add(A, "read_record", 5 + i);
    }
    assertThatThrownBy(() -> limits(log, props(5, 100, 6, 2, 5)).check(ORG, A, false, HEAVY))
        .isInstanceOf(AgentRejection.class);
    assertThatCode(() -> limits(log, props(6, 100, 6, 2, 5)).check(ORG, A, false, HEAVY))
        .doesNotThrowAnyException();
  }

  @Test
  void 창_밖의_호출은_세지_않는다() {
    Log log = new Log();
    for (int i = 0; i < 10; i++) {
      log.add(A, "read_record", 61 + i);
    }

    assertThat(limits(log, props(3, 100, 6, 2, 5)).check(ORG, A, false, HEAVY)).isEqualTo(2);
  }

  @Test
  void 한도_계산은_접근_기록을_한_번만_읽는다() {
    Log log = new Log();
    limits(log, props(3, 100, 6, 2, 5)).check(ORG, A, true, HEAVY);

    assertThat(log.reads).isEqualTo(1);
  }

  @Test
  void 연결별_동시_상한을_넘는_호출은_기다리지_않고_거절한다() {
    AgentLimits limits = limits(new Log(), props(60, 100, 6, 2, 5));
    limits.acquire(A);
    limits.acquire(A);

    assertThatThrownBy(() -> limits.acquire(A))
        .isInstanceOfSatisfying(
            AgentRejection.class, e -> assertThat(e.retryAfterSeconds()).isEqualTo(1));
    limits.acquire(B); // 다른 연결은 영향이 없다

    limits.release(A);
    assertThatCode(() -> limits.acquire(A)).doesNotThrowAnyException();
  }

  @Test
  void 서버_전체_동시_상한을_넘는_호출은_연결이_달라도_거절한다() {
    AgentLimits limits = limits(new Log(), props(60, 100, 6, 2, 3));
    limits.acquire(A);
    limits.acquire(B);
    limits.acquire(UUID.randomUUID());

    assertThatThrownBy(() -> limits.acquire(UUID.randomUUID())).isInstanceOf(AgentRejection.class);
  }

  @Test
  void 거절된_호출이_자리를_새게_하지_않는다() {
    AgentLimits limits = limits(new Log(), props(60, 100, 6, 1, 2));
    limits.acquire(A);
    for (int i = 0; i < 10; i++) {
      assertThatThrownBy(() -> limits.acquire(A)).isInstanceOf(AgentRejection.class);
    }
    limits.release(A);

    // 서버 전체 두 자리가 남아 있어야 한다
    assertThatCode(
            () -> {
              limits.acquire(A);
              limits.acquire(B);
            })
        .doesNotThrowAnyException();
  }

  @Test
  void 동시에_몰려도_통과한_수는_동시_상한을_넘지_않는다() throws Exception {
    int cap = 3;
    AgentLimits limits = limits(new Log(), props(60, 100, 6, cap, 100));
    int threads = 20;
    ExecutorService pool = Executors.newFixedThreadPool(threads);
    CountDownLatch start = new CountDownLatch(1);
    CountDownLatch hold = new CountDownLatch(1);
    AtomicInteger passed = new AtomicInteger();
    List<java.util.concurrent.Future<?>> done = new ArrayList<>();
    for (int i = 0; i < threads; i++) {
      done.add(
          pool.submit(() -> {
            start.await();
            try {
              limits.acquire(A);
              passed.incrementAndGet();
              hold.await();
            } catch (AgentRejection e) {
              // 거절
            }
            return null;
          }));
    }
    start.countDown();
    long until = System.nanoTime() + Duration.ofSeconds(5).toNanos();
    while (System.nanoTime() < until && passed.get() < cap) {
      Thread.sleep(10);
    }
    Thread.sleep(200);
    int seen = passed.get();
    hold.countDown();
    for (var f : done) {
      f.get();
    }
    pool.shutdown();

    assertThat(seen).isEqualTo(cap);
  }
}
