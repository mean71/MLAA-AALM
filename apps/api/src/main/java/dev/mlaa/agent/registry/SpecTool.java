package dev.mlaa.agent.registry;

import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.ToolCall;
import dev.mlaa.agent.gateway.ToolDefinition;
import dev.mlaa.agent.gateway.ToolResult;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import org.jspecify.annotations.Nullable;

/** 등록표의 한 줄로 서는 도구 — 이름 · 행위 · 무거움 · 설명 · 입력 모양은 등록표에서, 하는 일은 실행 함수에서 */
public final class SpecTool implements ToolDefinition {

  /** 대상 기록의 종류로 갈리는 행위 */
  @FunctionalInterface
  public interface ActionOf {
    String of(ToolCall call);
  }

  /** 행위 판정 뒤에도 받지 않는 까닭 */
  @FunctionalInterface
  public interface Refusal {
    @Nullable String of(AgentConnection connection, ToolCall call);
  }

  private final ToolSpec spec;
  private final KindCatalog kinds;
  private final Function<ToolCall, List<UUID>> records;
  private final @Nullable ActionOf action;
  private final @Nullable Refusal refusal;
  private final BiFunction<AgentConnection, ToolCall, ToolResult> run;

  private SpecTool(
      ToolSpec spec,
      KindCatalog kinds,
      Function<ToolCall, List<UUID>> records,
      @Nullable ActionOf action,
      @Nullable Refusal refusal,
      BiFunction<AgentConnection, ToolCall, ToolResult> run) {
    this.spec = spec;
    this.kinds = kinds;
    this.records = records;
    this.action = action;
    this.refusal = refusal;
    this.run = run;
  }

  /** 기록에 닿지 않고 행위가 하나로 정해진 도구 */
  public static SpecTool of(
      ToolSpec spec, KindCatalog kinds, BiFunction<AgentConnection, ToolCall, ToolResult> run) {
    return new SpecTool(spec, kinds, call -> List.of(), null, null, run);
  }

  /** 호출이 기록 하나를 가리키는 도구 */
  public SpecTool onRecord(Function<ToolCall, @Nullable UUID> record) {
    return onRecords(call -> {
      UUID id = record.apply(call);
      return id == null ? List.of() : List.of(id);
    });
  }

  /** 호출이 기록 여럿을 가리키는 도구 — 첫 번째가 접근 기록의 대상 */
  public SpecTool onRecords(Function<ToolCall, List<UUID>> records) {
    return new SpecTool(spec, kinds, records, action, refusal, run);
  }

  /** 행위가 종류나 대상 기록으로 갈리는 도구 */
  public SpecTool actionBy(ActionOf action) {
    return new SpecTool(spec, kinds, records, action, refusal, run);
  }

  /** 사람이 하는 일이라 받지 않는 경우가 있는 도구 */
  public SpecTool refusing(Refusal refusal) {
    return new SpecTool(spec, kinds, records, action, refusal, run);
  }

  @Override
  public String name() {
    return spec.name();
  }

  @Override
  public List<String> actions() {
    List<String> result = new ArrayList<>();
    for (String action : spec.actions()) {
      if (action.equals(ToolSpec.KIND_ACTIONS)) {
        result.addAll(kinds.allActions());
      } else {
        result.add(action);
      }
    }
    return result;
  }

  @Override
  public String action(ToolCall call) {
    return action == null ? actions().get(0) : action.of(call);
  }

  @Override
  public boolean writes() {
    return spec.writes();
  }

  @Override
  public boolean heavy() {
    return spec.heavy();
  }

  @Override
  public List<UUID> records(ToolCall call) {
    return records.apply(call);
  }

  @Override
  public @Nullable String refusal(AgentConnection connection, ToolCall call) {
    return refusal == null ? null : refusal.of(connection, call);
  }

  @Override
  public ToolResult run(AgentConnection connection, ToolCall call) {
    return run.apply(connection, call);
  }

  @Override
  public String description() {
    return spec.description();
  }

  @Override
  public Map<String, Object> inputSchema(Set<String> allowedActions) {
    @SuppressWarnings("unchecked")
    Map<String, Object> schema = (Map<String, Object>) fill(spec.input(), allowedActions);
    return schema;
  }

  private Object fill(Object node, Set<String> allowed) {
    if (node instanceof Map<?, ?> map) {
      Map<String, Object> copy = new LinkedHashMap<>();
      boolean kindList = false;
      Object values = null;
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        String key = String.valueOf(entry.getKey());
        if (key.equals("x-kind")) {
          kindList = true;
        } else if (key.equals("x-kind-values")) {
          values = entry.getValue();
        } else {
          copy.put(key, fill(entry.getValue(), allowed));
        }
      }
      if (kindList) {
        copy.put("enum", kinds.kindsOf(allowed));
      }
      if ("create".equals(values)) {
        copy.put("oneOf", kinds.valueSchemas(allowed));
      }
      return copy;
    }
    if (node instanceof List<?> list) {
      List<Object> copy = new ArrayList<>();
      list.forEach(item -> copy.add(fill(item, allowed)));
      return copy;
    }
    return node;
  }
}
