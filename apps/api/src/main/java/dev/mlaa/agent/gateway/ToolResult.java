package dev.mlaa.agent.gateway;

import dev.mlaa.foundation.audit.toolcall.ToolCallLog;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 도구의 결과 — 접근 기록에 남길 대상을 함께 돌려준다.
 *
 * @param body 호출자에게 돌려줄 본문
 * @param target 하나짜리 조회 · 쓰기가 닿은 기록(없으면 null)
 * @param targetVersion 그 기록의 그때 버전
 * @param returned 목록처럼 여러 기록을 돌려줬을 때 돌려준 기록과 버전 — 돌려준 줄만큼 남는다
 */
public record ToolResult(
    Object body,
    @Nullable UUID target,
    @Nullable Integer targetVersion,
    List<ToolCallLog.Target> returned) {

  public ToolResult {
    returned = returned == null ? List.of() : List.copyOf(returned);
  }

  /** 기록 하나를 돌려준 결과 */
  public static ToolResult of(Object body, UUID target, int version) {
    return new ToolResult(body, target, version, List.of());
  }

  /** 기록에 닿지 않는 결과 */
  public static ToolResult of(Object body) {
    return new ToolResult(body, null, null, List.of());
  }

  /** 여러 기록을 돌려준 결과 */
  public static ToolResult list(Object body, List<ToolCallLog.Target> returned) {
    return new ToolResult(body, null, null, returned);
  }
}
