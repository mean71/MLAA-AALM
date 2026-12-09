package dev.mlaa.agent.registry;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 도구 등록표(resources/agent/tools.json) — 도구의 이름 · 행위 · 사람 길의 같은 연산 · 입력 모양의 원천 */
@Component
public class ToolRegistry {

  /** 등록표 위치 */
  public static final String LOCATION = "agent/tools.json";

  private final Map<String, ToolSpec> specs;

  ToolRegistry() {
    this.specs = read();
  }

  /** 이름으로 찾는다 — 없으면 등록표에 없는 도구다 */
  public ToolSpec get(String name) {
    ToolSpec spec = specs.get(name);
    if (spec == null) {
      throw new IllegalStateException("도구 등록표에 없는 도구: " + name);
    }
    return spec;
  }

  /** 등록표의 모든 줄 */
  public List<ToolSpec> all() {
    return List.copyOf(specs.values());
  }

  private static Map<String, ToolSpec> read() {
    JsonMapper mapper = JsonMapper.builder().build();
    try (InputStream in = new ClassPathResource(LOCATION).getInputStream()) {
      JsonNode root = mapper.readTree(in);
      Map<String, ToolSpec> result = new LinkedHashMap<>();
      for (JsonNode node : root.path("tools")) {
        List<String> actions = mapper.convertValue(node.path("actions"), new StringList());
        @SuppressWarnings("unchecked")
        Map<String, Object> input = mapper.convertValue(node.path("input"), Map.class);
        ToolSpec spec =
            new ToolSpec(
                node.path("name").asString(),
                node.path("mode").asString(),
                node.path("optional").asBoolean(false),
                node.path("heavy").asBoolean(false),
                actions,
                node.path("operation").asString(),
                node.path("service").asString(),
                node.path("description").asString(),
                input);
        if (result.put(spec.name(), spec) != null) {
          throw new IllegalStateException("도구 등록표에 같은 이름이 둘: " + spec.name());
        }
      }
      return result;
    } catch (IOException e) {
      throw new UncheckedIOException("도구 등록표를 읽지 못했다", e);
    }
  }

  private static final class StringList
      extends tools.jackson.core.type.TypeReference<List<String>> {}
}
