package dev.mlaa.agent.registry;

import dev.mlaa.foundation.records.spi.KindSource;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 종류 정의에서 읽은 것 — 종류마다 쓰기 행위와 값 칸. 도구의 입력 모양은 손으로 적지 않고 여기서 만든다(정의와 어긋나지 않게).
 *
 * <p>모양은 안내일 뿐이다. 값을 가르는 것은 사람 길과 같은 서버 검사다.
 */
@Component
public class KindCatalog {

  /** 제품의 종류 정의 자리 — 기록 등록부와 같다 */
  static final String PRODUCT_KINDS = "classpath*:kinds/**/*.json";

  private final List<KindSource> sources;
  private volatile @Nullable Map<String, JsonNode> kinds;

  @Autowired
  KindCatalog(ObjectProvider<KindSource> sources) {
    this(sources.orderedStream().toList());
  }

  KindCatalog(List<KindSource> sources) {
    this.sources = sources;
  }

  /** 종류 이름 → 쓰기 행위 */
  public Map<String, String> actions() {
    Map<String, String> result = new LinkedHashMap<>();
    load().forEach((name, node) -> result.put(name, node.path("rule").path("action").asString()));
    return result;
  }

  /** 그 종류의 쓰기 행위(모르는 종류면 null) */
  public @Nullable String action(String kind) {
    JsonNode node = load().get(kind);
    return node == null ? null : node.path("rule").path("action").asString();
  }

  /** 종류 정의가 쓰는 쓰기 행위 전부 */
  public Set<String> allActions() {
    return new TreeSet<>(actions().values());
  }

  /** 행위가 허용된 종류 이름들 */
  public List<String> kindsOf(Set<String> allowedActions) {
    List<String> names = new ArrayList<>();
    actions()
        .forEach((name, action) -> {
          if (allowedActions.contains(action)) {
            names.add(name);
          }
        });
    return names;
  }

  /** 종류마다 값 칸의 입력 모양 — 허용된 종류만 */
  public List<Map<String, Object>> valueSchemas(Set<String> allowedActions) {
    List<Map<String, Object>> branches = new ArrayList<>();
    for (String name : kindsOf(allowedActions)) {
      JsonNode node = load().get(name);
      Map<String, Object> branch = new LinkedHashMap<>();
      branch.put("title", name);
      Map<String, Object> properties = new LinkedHashMap<>();
      List<String> required = new ArrayList<>();
      fields(node.path("fields"), properties, required);
      for (JsonNode array : node.path("line_arrays")) {
        Map<String, Object> item = new LinkedHashMap<>();
        Map<String, Object> itemProperties = new LinkedHashMap<>();
        List<String> itemRequired = new ArrayList<>();
        fields(array.path("fields"), itemProperties, itemRequired);
        item.put("type", "object");
        item.put("properties", itemProperties);
        if (!itemRequired.isEmpty()) {
          item.put("required", itemRequired);
        }
        properties.put(array.path("name").asString(), Map.of("type", "array", "items", item));
      }
      branch.put("type", "object");
      branch.put("properties", properties);
      if (!required.isEmpty()) {
        branch.put("required", required);
      }
      Map<String, Object> wrapper = new LinkedHashMap<>();
      wrapper.put("title", name);
      wrapper.put("properties", Map.of("kind", Map.of("const", name), "field_values", branch));
      branches.add(wrapper);
    }
    return branches;
  }

  private static void fields(
      JsonNode fields, Map<String, Object> properties, List<String> required) {
    for (JsonNode field : fields) {
      String key = field.path("key").asString();
      Map<String, Object> schema = new LinkedHashMap<>();
      switch (field.path("type").asString()) {
        case "integer" -> {
          schema.put("type", "integer");
          if (field.has("min")) {
            schema.put("minimum", field.path("min").asInt());
          }
        }
        case "boolean" -> schema.put("type", "boolean");
        case "code" -> {
          schema.put("type", "string");
          if (field.has("values")) {
            schema.put("enum", strings(field.path("values")));
          }
        }
        case "code-list" -> {
          Map<String, Object> items = new LinkedHashMap<>();
          items.put("type", "string");
          if (field.has("values")) {
            items.put("enum", strings(field.path("values")));
          }
          schema.put("type", "array");
          schema.put("items", items);
        }
        case "id", "member" -> {
          schema.put("type", "string");
          schema.put("format", "uuid");
        }
        case "date" -> {
          schema.put("type", "string");
          schema.put("format", "date");
        }
        default -> {
          schema.put("type", "string");
          if (field.has("max")) {
            schema.put("maxLength", field.path("max").asInt());
          }
        }
      }
      properties.put(key, schema);
      if (field.path("required").asBoolean(false)) {
        required.add(key);
      }
    }
  }

  private static List<String> strings(JsonNode array) {
    List<String> values = new ArrayList<>();
    array.forEach(v -> values.add(v.asString()));
    return values;
  }

  private Map<String, JsonNode> load() {
    Map<String, JsonNode> loaded = kinds;
    if (loaded == null) {
      JsonMapper mapper = JsonMapper.builder().build();
      Map<String, JsonNode> read = new LinkedHashMap<>();
      try {
        List<Resource> files =
            new ArrayList<>(
                Arrays.asList(
                    new PathMatchingResourcePatternResolver().getResources(PRODUCT_KINDS)));
        for (KindSource source : sources) {
          files.addAll(source.files());
        }
        for (Resource file : files) {
          try (InputStream in = file.getInputStream()) {
            JsonNode node = mapper.readTree(in);
            read.put(node.path("kind").asString(), node);
          }
        }
      } catch (IOException e) {
        throw new UncheckedIOException("종류 정의를 읽지 못했다", e);
      }
      kinds = loaded = read;
    }
    return loaded;
  }
}
