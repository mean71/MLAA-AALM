package dev.mlaa.agent.registry;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.foundation.records.spi.KindSource;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.json.JsonMapper;

/** 도구 목록 크기 — 모든 행위가 허용된 가장 큰 경우가 한 번에 5만 글자 안인지 잰다(DB 없이). */
class ToolCatalogSizeTests {

  private static final int LIMIT = 50_000;

  @Test
  void 모든_행위가_허용된_도구_목록이_한도_안이다() throws Exception {
    KindSource source =
        () ->
            List.of(
                new PathMatchingResourcePatternResolver()
                    .getResources("classpath*:kinds/**/*.json"));
    KindCatalog kinds = new KindCatalog(source);
    ToolRegistry registry = new ToolRegistry();
    Set<String> all = new java.util.TreeSet<>(kinds.allActions());
    for (ToolSpec spec : registry.all()) {
      all.addAll(spec.actions());
    }
    all.remove(ToolSpec.KIND_ACTIONS);
    JsonMapper mapper = JsonMapper.builder().build();
    List<Object> tools = new ArrayList<>();
    int largest = 0;
    String largestName = "";
    for (ToolSpec spec : registry.all()) {
      SpecTool tool = SpecTool.of(spec, kinds, (c, call) -> null);
      Map<String, Object> schema = tool.inputSchema(all);
      int size = mapper.writeValueAsString(schema).length();
      if (size > largest) {
        largest = size;
        largestName = spec.name();
      }
      tools.add(
          Map.of("name", spec.name(), "description", tool.description(), "inputSchema", schema));
    }
    int total = mapper.writeValueAsString(tools).length();
    System.out.println(
        "TOOLS_LIST_SIZE total="
            + total
            + " tools="
            + tools.size()
            + " largest="
            + largestName
            + ":"
            + largest);
    assertThat(total).isLessThan(LIMIT);
  }
}
