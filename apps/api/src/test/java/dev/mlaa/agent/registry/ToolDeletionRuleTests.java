package dev.mlaa.agent.registry;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 에이전트 도구의 지움 규칙 — 지움은 휴지통으로 옮기기뿐이고, 되돌림은 새 판으로 쓴다. 영구 삭제하는 도구가 등록표에 들어오면 이 시험이 막는다. */
class ToolDeletionRuleTests {

  private static final Pattern PERMANENT =
      Pattern.compile("(?i)영구|purge|permanent|hard[_ -]?delete|destroy|erase|wipe");

  @Test
  void 영구_삭제류_도구는_없다() throws IOException {
    Map<String, JsonNode> operations = contractOperations();
    for (ToolSpec spec : new ToolRegistry().all()) {
      assertThat(spec.name() + " " + spec.description())
          .as(spec.name() + " 이름 · 설명")
          .doesNotContainPattern(PERMANENT);
      if (!"write".equals(spec.mode())) {
        continue;
      }
      JsonNode op = operations.get(spec.operation());
      assertThat(op).as(spec.name() + "의 연산 " + spec.operation() + "이 계약에 있다").isNotNull();
      assertThat(op.get("method").asString())
          .as(spec.name() + "는 HTTP DELETE 연산을 부르지 않는다")
          .isNotEqualTo("delete");
      String text = op.path("summary").asString("") + " " + op.path("description").asString("");
      assertThat(text).as(spec.name() + "가 부르는 연산의 계약 글").doesNotContainPattern(PERMANENT);
    }
  }

  @Test
  void 지우기_도구는_휴지통으로_옮기기와_꺼내기뿐이다() {
    List<ToolSpec> deleting =
        new ToolRegistry()
            .all().stream()
                .filter(s -> s.name().matches(".*(delete|remove|trash|purge|clear|drop).*"))
                .toList();

    assertThat(deleting).extracting(ToolSpec::name).containsExactly("record_delete");
    ToolSpec delete = deleting.get(0);
    assertThat(delete.service()).isEqualTo("RecordWrites.delete");
    assertThat(delete.description()).startsWith("휴지통으로 옮기기");
    assertThat(new ToolRegistry().get("record_restore").description()).startsWith("휴지통에서 꺼내기");
  }

  /** 계약의 operationId → {method, summary, description} */
  private static Map<String, JsonNode> contractOperations() throws IOException {
    JsonNode root;
    try (InputStream in = new ClassPathResource("openapi/mlaa.json").getInputStream()) {
      root = JsonMapper.builder().build().readTree(in);
    }
    Map<String, JsonNode> byId = new HashMap<>();
    JsonMapper json = JsonMapper.builder().build();
    for (Map.Entry<String, JsonNode> path : root.get("paths").properties()) {
      for (Map.Entry<String, JsonNode> m : path.getValue().properties()) {
        JsonNode id = m.getValue().get("operationId");
        if (id != null) {
          byId.put(
              id.asString(),
              json.createObjectNode()
                  .put("method", m.getKey())
                  .put("summary", m.getValue().path("summary").asString(""))
                  .put("description", m.getValue().path("description").asString("")));
        }
      }
    }
    return byId;
  }
}
