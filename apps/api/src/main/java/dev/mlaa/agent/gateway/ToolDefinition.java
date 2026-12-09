package dev.mlaa.agent.gateway;

import java.util.List;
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

  /** 이 호출이 판정받을 행위 — 인자에 따라 종류별 쓰기 행위로 갈리는 도구가 채운다 */
  String action(ToolCall call);

  /** 쓰는 도구인가 */
  boolean writes();

  /** 무거운 도구인가(목록 · 검색 · 문서) — 연결별 무거운 호출 한도를 더 본다 */
  boolean heavy();

  /** 호출이 가리킨 기록(없으면 null) — 관문이 그 기록이 연결의 프로젝트 것인지 확인한다 */
  @Nullable UUID record(ToolCall call);

  /** 관문을 지난 호출을 돌린다 — 조직 맥락이 걸린 트랜잭션 안이다 */
  ToolResult run(AgentConnection connection, ToolCall call);
}
