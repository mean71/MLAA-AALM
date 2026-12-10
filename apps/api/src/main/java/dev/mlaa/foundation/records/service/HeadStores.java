package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.HeadRead;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.RecordVersionKey;
import dev.mlaa.foundation.records.domain.StoredLine;
import dev.mlaa.foundation.records.mapper.HeadStoreMapper;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 머리 표 저장 — 종류 정의에 머리 표(표 이름 · 칸 대응)가 적힌 종류는 그 칸의 값을 버전마다 한 줄로 머리 표에 두고, 값 묶음에는 대응 없는 칸만 둔다. 읽을 때
 * 머리 표의 값을 값 묶음에 붙여 한 묶음으로 돌려준다. 어느 종류든 같은 길이고, 종류마다 다른 것은 정의 파일의 대응뿐이다.
 */
@Component
class HeadStores {

  /** 값 묶음(jsonb)이 키를 두는 차례 — 짧은 키 먼저, 길이가 같으면 바이트 순 */
  private static final Comparator<String> STORED_ORDER = HeadStores::storedOrder;

  private final HeadStoreMapper mapper;
  private final JsonMapper json = JsonMapper.builder().build();

  HeadStores(HeadStoreMapper mapper) {
    this.mapper = mapper;
  }

  private static int storedOrder(String left, String right) {
    byte[] a = left.getBytes(StandardCharsets.UTF_8);
    byte[] b = right.getBytes(StandardCharsets.UTF_8);
    return a.length != b.length
        ? Integer.compare(a.length, b.length)
        : Arrays.compareUnsigned(a, b);
  }

  /** 값 묶음에 남길 칸 — 머리 표에 놓이는 칸을 뺀 것(머리 표가 없는 종류는 그대로) */
  static Map<String, Object> kept(KindDefinition definition, Map<String, Object> scalars) {
    KindDefinition.HeadStore store = definition.store();
    if (store == null) {
      return scalars;
    }
    Map<String, Object> kept = new LinkedHashMap<>(scalars);
    kept.keySet().removeAll(store.columns().keySet());
    return kept;
  }

  /** 한 버전의 머리 표 줄을 넣는다 — 검증한 값(칸 키 → 값). 머리 표가 없는 종류면 아무 일도 하지 않는다 */
  void insert(
      KindDefinition definition,
      UUID organizationId,
      UUID recordId,
      int version,
      Map<String, Object> scalars) {
    KindDefinition.HeadStore store = definition.store();
    if (store == null) {
      return;
    }
    List<StoredLine.Value> values = new ArrayList<>();
    for (KindDefinition.Field field : definition.fields()) {
      String column = store.columns().get(field.key());
      if (column != null) {
        values.add(new StoredLine.Value(column, field.type(), scalars.get(field.key())));
      }
    }
    mapper.insert(store.table(), organizationId, recordId, version, values);
  }

  /** 여러 기록 버전의 머리 표 값 — 머리 표마다 한 문장으로 읽는다. 기록 버전마다 칸 키 → 값(값이 있는 칸만). 머리 표가 없는 종류의 버전은 결과에 없다. */
  Map<RecordVersionKey, Map<String, Object>> read(
      Collection<Map.Entry<RecordVersionKey, KindDefinition>> versions) {
    Map<String, List<RecordVersionKey>> byTable = new LinkedHashMap<>();
    Map<RecordVersionKey, KindDefinition> definitions = new HashMap<>();
    for (Map.Entry<RecordVersionKey, KindDefinition> entry : versions) {
      KindDefinition.HeadStore store = entry.getValue().store();
      if (store != null) {
        byTable.computeIfAbsent(store.table(), any -> new ArrayList<>()).add(entry.getKey());
        definitions.put(entry.getKey(), entry.getValue());
      }
    }
    Map<RecordVersionKey, Map<String, Object>> result = new HashMap<>();
    for (Map.Entry<String, List<RecordVersionKey>> table : byTable.entrySet()) {
      List<RecordVersionKey> keys = table.getValue().stream().distinct().toList();
      for (HeadRead row : mapper.rows(table.getKey(), keys)) {
        RecordVersionKey key = new RecordVersionKey(row.recordId(), row.version());
        KindDefinition definition = definitions.get(key);
        KindDefinition.HeadStore store = definition == null ? null : definition.store();
        if (store == null) {
          continue;
        }
        Map<String, Object> raw = json.readValue(row.row(), new TypeReference<>() {});
        Map<String, Object> values = new LinkedHashMap<>();
        store
            .columns()
            .forEach((field, column) -> {
              Object value = raw.get(column);
              if (value != null) {
                values.put(field, typed(definition, field, value));
              }
            });
        result.put(key, values);
      }
    }
    return result;
  }

  /** 수 칸을 글 컬럼에 두는 표(줄 번호를 가리키는 칸)는 읽을 때 수로 돌려놓는다 */
  private static Object typed(KindDefinition definition, String key, Object value) {
    boolean number =
        definition.fields().stream()
            .anyMatch(field -> field.key().equals(key) && field.type().equals("integer"));
    return number && value instanceof String text ? Integer.valueOf(text) : value;
  }

  /**
   * 값 묶음에 머리 표의 값을 붙인다 — 값 묶음만 쓰던 때와 같은 차례로. 머리 표가 있는 종류인데 그 버전의 줄이 없으면 자료가 어긋난 것이다(버전을 넣을 때 늘 함께
   * 넣는다).
   */
  static Map<String, Object> merged(
      KindDefinition definition,
      RecordVersionKey key,
      Map<String, Object> kept,
      Map<RecordVersionKey, Map<String, Object>> heads) {
    if (definition.store() == null) {
      return kept;
    }
    Map<String, Object> head = heads.get(key);
    if (head == null) {
      throw new IllegalStateException(
          "머리 표에 버전의 줄이 없다 — " + definition.kind() + " " + key.recordId() + " v" + key.version());
    }
    Map<String, Object> ordered = new TreeMap<>(STORED_ORDER);
    ordered.putAll(kept);
    ordered.putAll(head);
    return new LinkedHashMap<>(ordered);
  }
}
