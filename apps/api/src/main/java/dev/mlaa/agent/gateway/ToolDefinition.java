package dev.mlaa.agent.gateway;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 도구 하나의 정의 — 관문은 이 정의로 판정하고, 도구는 {@link #run}만 채운다.
 *
 * <p>쓰기 도구는 방식이 미리보기면 저장 없이 돌고, 확정이면 저장한다. 도구가 서비스에 주체 종류를 알리거나 분기하지 않는다 — 사람과 같은 서비스를 부른다.
 */
public interface ToolDefinition {

  /** 도구 이름 */
  String name();

  /** 이 도구가 부를 수 있는 행위들 — 목록에는 이 가운데 하나라도 할 수 있어야 나온다 */
  List<String> actions();

  /**
   * 이 호출이 판정받을 행위 — 인자나 대상 기록의 종류에 따라 종류별 쓰기 행위로 갈리는 도구가 채운다. 관문이 조직 맥락이 걸린 트랜잭션 안에서 부르므로 기록을 읽어도
   * 된다
   */
  String action(ToolCall call);

  /** 행위 판정을 지난 뒤에도 사람이 하는 일이라 도구가 받지 않는 경우의 까닭(없으면 null). 관문이 거부로 남긴다 — 조직 맥락이 걸린 트랜잭션 안에서 부른다 */
  default @Nullable String refusal(AgentConnection connection, ToolCall call) {
    return null;
  }

  /** 도구 목록에 싣는 설명 */
  default String description() {
    return name();
  }

  /**
   * 도구 목록에 싣는 입력 모양(JSON Schema) — 이 연결이 지금 할 수 있는 행위들 안에서만 값 목록을 낸다
   *
   * @param allowedActions 이 연결이 부를 수 있고 책임 계정이 할 수 있는 행위들
   */
  default Map<String, Object> inputSchema(Set<String> allowedActions) {
    return Map.of("type", "object");
  }

  /** 쓰는 도구인가 */
  boolean writes();

  /** 무거운 도구인가(목록 · 검색 · 문서) — 연결별 무거운 호출 한도를 더 본다 */
  boolean heavy();

  /** 호출이 가리킨 기존 기록 전부(없으면 빈 목록) — 관문이 서비스를 부르기 전에 모두 연결의 프로젝트 것인지 확인한다. 첫 번째가 접근 기록의 대상이다 */
  List<UUID> records(ToolCall call);

  /** 관문을 지난 호출을 돌린다 — 조직 맥락이 걸린 트랜잭션 안이다 */
  ToolResult run(AgentConnection connection, ToolCall call);
}
