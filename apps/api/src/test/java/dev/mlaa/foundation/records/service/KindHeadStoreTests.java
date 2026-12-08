package dev.mlaa.foundation.records.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.foundation.records.domain.KindDefinition;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** 머리 표(값 묶음의 칸을 두는, 버전마다 한 줄인 표) — 정의 검사 · 값 묶음에 남는 칸 · 붙여 읽은 값의 차례 · 수 칸의 가장 작은 값 */
class KindHeadStoreTests {

  private static final String FIELDS =
      """
      "fields": [
        {"key": "t.name", "type": "text", "required": true, "max": 10},
        {"key": "t.rows", "type": "integer", "required": false, "min": 0},
        {"key": "t.tags", "type": "code-list", "required": false, "values": ["가", "나"]},
        {"key": "t.note", "type": "text", "required": false}
      ]
      """;

  private final JsonMapper json = JsonMapper.builder().build();

  private KindDefinition definition(String store) {
    return json.readValue(
        "{\"kind\": \"시험\", \"def_ver\": \"1\", %s, \"store\": %s}".formatted(FIELDS, store),
        KindDefinition.class);
  }

  private static void check(KindDefinition definition) {
    KindRegistry.check(definition, "시험.json");
  }

  @Test
  void 머리_표_대응은_이_종류의_칸_일부만_적어도_되고_값_묶음에는_나머지만_남는다() {
    KindDefinition definition =
        definition(
            "{\"table\": \"t_version\", \"columns\": {\"t.name\": \"name\", \"t.rows\": \"rows\"}}");
    check(definition);
    Map<String, Object> scalars = new LinkedHashMap<>();
    scalars.put("t.name", "주문");
    scalars.put("t.rows", 3);
    scalars.put("t.note", "메모");
    assertThat(HeadStores.kept(definition, scalars)).containsExactly(Map.entry("t.note", "메모"));
    assertThat(scalars).hasSize(3);
  }

  @Test
  void 표와_칸_이름의_꼴이_틀리거나_없는_칸을_가리키면_등록하지_않는다() {
    for (String store :
        List.of(
            "{\"table\": \"t_version; drop\", \"columns\": {\"t.name\": \"name\"}}",
            "{\"table\": \"t_version\", \"columns\": {\"t.name\": \"Name\"}}",
            "{\"table\": \"t_version\", \"columns\": {\"t.name\": \"name\", \"t.rows\": \"name\"}}",
            "{\"table\": \"t_version\", \"columns\": {\"t.name\": \"rec_id\"}}",
            "{\"table\": \"t_version\", \"columns\": {\"t.none\": \"none\"}}",
            "{\"table\": \"t_version\", \"columns\": {\"t.tags\": \"tags\"}}",
            "{\"table\": \"t_version\", \"columns\": {}}",
            "{\"columns\": {\"t.name\": \"name\"}}")) {
      assertThatThrownBy(() -> check(definition(store)))
          .as(store)
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("머리 표");
    }
  }

  @Test
  void 붙여_읽은_값은_값_묶음에_두던_때의_차례다() {
    KindDefinition definition =
        definition(
            "{\"table\": \"t_version\", \"columns\": {\"t.name\": \"name\", \"t.rows\": \"rows\"}}");
    var key =
        new dev.mlaa.foundation.records.domain.RecordVersionKey(java.util.UUID.randomUUID(), 1);
    Map<String, Object> merged =
        HeadStores.merged(
            definition,
            key,
            Map.of("t.note", "메모"),
            Map.of(key, Map.of("t.rows", 3, "t.name", "주문")));
    assertThat(merged.keySet()).containsExactly("t.name", "t.note", "t.rows");
    // 머리 표가 있는 종류인데 그 버전의 줄이 없으면 값이 빈 것처럼 읽지 않고 멈춘다
    assertThatThrownBy(() -> HeadStores.merged(definition, key, Map.of(), Map.of()))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void 수_칸의_가장_작은_값보다_작으면_받지_않고_수가_아닌_칸에는_적지_못한다() {
    KindDefinition definition = definition("null");
    check(definition);
    assertThat(KindValidator.validate(definition, Map.of("t.name", "주문", "t.rows", 0)).scalars())
        .containsEntry("t.rows", 0);
    assertThatThrownBy(
            () -> KindValidator.validate(definition, Map.of("t.name", "주문", "t.rows", -1)))
        .hasMessageContaining("0 이상");
    KindDefinition wrong =
        json.readValue(
            """
            {"kind": "시험", "def_ver": "1",
             "fields": [{"key": "t.name", "type": "text", "required": true, "min": 1}]}
            """,
            KindDefinition.class);
    assertThatThrownBy(() -> check(wrong)).hasMessageContaining("가장 작은 값");
  }
}
