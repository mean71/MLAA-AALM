package dev.mlaa.foundation.records.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.global.common.MlaaException;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** 줄 가리킴(같은 버전 안의 다른 줄을 가리키는 줄 칸) — 정의 검사와 값 검사 */
class KindLineRefTests {

  private final KindDefinition design;

  KindLineRefTests() throws IOException {
    design = new KindRegistry(List.of()).find("화면 설계서");
  }

  @Test
  void 제품_종류_정의는_모두_검사를_지나고_화면_설계서가_있다() {
    assertThat(design).isNotNull();
    assertThat(design.arrays().getFirst().lineRefs()).hasSize(1);
  }

  @Test
  void 부모_영역과_배치가_같은_요청의_영역_줄을_가리키면_받는다() {
    KindValidator.Validated validated =
        KindValidator.validate(design, values(items(), layouts("1")));
    assertThat(validated.lines().get("sci_lines")).hasSize(3);
  }

  @Test
  void 없는_번호를_부모_영역으로_가리키면_받지_않는다() {
    List<Map<String, Object>> items = items();
    items.get(2).put("sci.parent", "9");
    assertThatThrownBy(() -> KindValidator.validate(design, values(items, List.of())))
        .isInstanceOfSatisfying(
            MlaaException.class, e -> assertThat(e.getMessage() + e.toString()).isNotEmpty())
        .hasMessageContaining("가리킨 번호의 줄이 없습니다");
  }

  @Test
  void 영역이_아닌_항목을_부모나_배치로_가리키면_받지_않는다() {
    List<Map<String, Object>> items = items();
    items.get(2).put("sci.parent", "3");
    assertThatThrownBy(() -> KindValidator.validate(design, values(items, List.of())))
        .hasMessageContaining("가리킨 번호의 줄이 없습니다");
    assertThatThrownBy(() -> KindValidator.validate(design, values(items(), layouts("3"))))
        .hasMessageContaining("가리킨 번호의 줄이 없습니다");
  }

  @Test
  void 영역끼리_돌고_도는_부모는_받지_않는다() {
    List<Map<String, Object>> items = items();
    items.get(0).put("sci.parent", "2");
    assertThatThrownBy(() -> KindValidator.validate(design, values(items, List.of())))
        .hasMessageContaining("제자리로");
  }

  @Test
  void 번호를_서버가_매길_새_줄은_가리킬_수_없다() {
    List<Map<String, Object>> items = items();
    items.get(1).remove("sci.no");
    assertThatThrownBy(() -> KindValidator.validate(design, values(items, List.of())))
        .hasMessageContaining("가리킨 번호의 줄이 없습니다");
  }

  @Test
  void 정의의_줄_가리킴이_없는_칸을_가리키면_서버가_뜨지_않는다() {
    String broken =
        """
        {"kind":"시험","def_ver":"1","fields":[],"line_arrays":[{"name":"a_lines","fields":[
         {"key":"a.no","type":"text","required":true},{"key":"a.up","type":"text","required":false}],
         "store":{"table":"a_line","columns":{"a.no":"no_text","a.up":"up"}},
         "refs":[{"field":"a.up","array":"a_lines","key":"a.none"}]}]}
        """;
    KindDefinition definition =
        JsonMapper.builder().build().readValue(broken, KindDefinition.class);
    assertThatThrownBy(() -> KindRegistry.check(definition, "시험.json"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("줄 가리킴");
  }

  private static List<Map<String, Object>> items() {
    return new java.util.ArrayList<>(
        List.of(
            line("1", "머리", "영역", null), line("2", "본문", "영역", "1"), line("3", "제목", "표시", "2")));
  }

  private static Map<String, Object> line(
      String no, String name, String kind, @org.jspecify.annotations.Nullable String parent) {
    Map<String, Object> line = new LinkedHashMap<>();
    line.put("sci.no", no);
    line.put("sci.name", name);
    line.put("sci.kind", kind);
    if (parent != null) {
      line.put("sci.parent", parent);
    }
    return line;
  }

  private static List<Map<String, Object>> layouts(String area) {
    Map<String, Object> layout = new LinkedHashMap<>();
    layout.put("scl.area", area);
    layout.put("scl.place", "본문");
    return List.of(layout);
  }

  private static Map<String, Object> values(
      List<Map<String, Object>> items, List<Map<String, Object>> layouts) {
    Map<String, Object> values = new LinkedHashMap<>();
    values.put("sds.screen", "01234567-89ab-4def-8123-456789abcdef");
    values.put("sci_lines", items);
    values.put("scl_lines", layouts);
    return values;
  }
}
