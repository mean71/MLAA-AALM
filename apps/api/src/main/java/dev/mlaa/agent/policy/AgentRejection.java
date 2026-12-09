package dev.mlaa.agent.policy;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.time.Duration;

/** 한도에 닿아 거절한 호출 — 언제 다시 해 볼 수 있는지와 남은 호출 수를 함께 알린다 */
public class AgentRejection extends MlaaException {

  private static final long serialVersionUID = 1L;

  private final long retryAfterSeconds;
  private final int remaining;

  public AgentRejection(String detail, Duration retryAfter, int remaining) {
    super(ErrorCode.RATE_LIMITED, detail);
    this.retryAfterSeconds = Math.max(1, (retryAfter.toMillis() + 999) / 1000);
    this.remaining = remaining;
  }

  /** 다시 해 볼 수 있기까지 초 */
  public long retryAfterSeconds() {
    return retryAfterSeconds;
  }

  /** 창 안에 남은 호출 수 */
  public int remaining() {
    return remaining;
  }
}
