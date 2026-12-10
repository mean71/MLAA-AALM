package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.LineCount;
import dev.mlaa.foundation.records.domain.LineRead;
import dev.mlaa.foundation.records.domain.RecordVersionKey;
import dev.mlaa.foundation.records.domain.StoredLine;
import dev.mlaa.foundation.records.mapper.LineStoreMapper;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 딸린 줄 저장 — 종류 정의의 줄 배열마다 적힌 줄 표(표 이름 · 칸 대응 · 차례)로 넣고 읽는다. 어느 종류든 같은 길이고, 종류마다 다른 것은 정의 파일의 대응뿐이다.
 */
@Component
class LineStores {

  private final LineStoreMapper mapper;
  private final JsonMapper json = JsonMapper.builder().build();

  LineStores(LineStoreMapper mapper) {
    this.mapper = mapper;
  }

  /** 이 줄 배열의 어느 버전에든 있었던 줄 ID */
  List<Integer> lineIdsEver(KindDefinition.LineArray array, UUID recordId) {
    return mapper.lineIdsEver(store(array).table(), store(array).idColumn(), recordId);
  }

  /**
   * 서버가 번호를 매기는 줄 배열에서, 번호 없이 온 새 줄에 번호를 매긴다 — 그 기록의 모든 버전과 이번 요청에서 쓴 가장 큰 숫자 번호의 다음부터 보낸 차례로. 숫자가
   * 아닌 번호(가져온 자료)는 셈에 넣지 않는다. 번호를 실어 온 새 줄이 이 기록의 어느 버전에서든 쓴 번호를 쓰면 그 줄의 순번을 돌려준다(없으면 -1) — 새 줄은 다른
   * 줄이므로 걷어낸 줄이든 남은 줄이든 그 번호를 물려받지 않는다.
   *
   * @param lines 검증한 줄(번호를 받으면 이 묶음에 넣는다)
   */
  int number(KindDefinition.LineArray array, UUID recordId, List<Map<String, Object>> lines) {
    KindDefinition.LineNumber number = array.number();
    if (number == null) {
      return -1;
    }
    String field = number.field();
    KindDefinition.LineStore store = store(array);
    long max = 0;
    List<String> used = mapper.valuesEver(store.table(), store.columns().get(field), recordId);
    for (String value : used) {
      max = Math.max(max, numeric(value));
    }
    for (int i = 0; i < lines.size(); i++) {
      Map<String, Object> line = lines.get(i);
      if (line.get(field) instanceof String given) {
        if (line.get(KindValidator.LINE_ID) == null && used.contains(given)) {
          return i;
        }
        max = Math.max(max, numeric(given));
      }
    }
    for (Map<String, Object> line : lines) {
      if (line.get(KindValidator.LINE_ID) == null && line.get(field) == null) {
        line.put(field, String.valueOf(++max));
      }
    }
    return -1;
  }

  /** 숫자만으로 된 번호의 값 — 아니면(또는 셈에 넣기에 너무 길면) 0 */
  private static long numeric(String value) {
    if (value.isEmpty() || value.length() > 9) {
      return 0;
    }
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c < '0' || c > '9') {
        return 0;
      }
    }
    return Long.parseLong(value);
  }

  /** 한 버전의 줄들을 넣는다 — 검증한 줄(칸 키 → 값)과 그 줄 ID */
  void insert(
      KindDefinition.LineArray array,
      UUID organizationId,
      UUID recordId,
      int version,
      List<Map<String, Object>> lines,
      List<Integer> lineIds) {
    if (lines.isEmpty()) {
      return;
    }
    KindDefinition.LineStore store = store(array);
    List<String> columns = new ArrayList<>();
    for (KindDefinition.Field field : array.fields()) {
      columns.add(store.columns().get(field.key()));
    }
    List<StoredLine> rows = new ArrayList<>();
    for (int i = 0; i < lines.size(); i++) {
      Map<String, Object> line = lines.get(i);
      List<StoredLine.Value> values = new ArrayList<>();
      for (KindDefinition.Field field : array.fields()) {
        values.add(
            new StoredLine.Value(
                store.columns().get(field.key()), field.type(), stored(line.get(field.key()))));
      }
      rows.add(new StoredLine(recordId, version, lineIds.get(i), values));
    }
    mapper.insert(store.table(), store.idColumn(), organizationId, columns, rows);
  }

  /** 한 버전의 줄 — 줄마다 line_id와 값이 있는 칸(코드 여럿은 늘 목록) */
  List<Map<String, Object>> read(KindDefinition.LineArray array, UUID recordId, int version) {
    KindDefinition.LineStore store = store(array);
    List<Map<String, Object>> result = new ArrayList<>();
    for (LineRead row :
        mapper.lines(store.table(), store.idColumn(), order(store), recordId, version)) {
      result.add(line(array, row));
    }
    return result;
  }

  /** 여러 기록 버전의 줄 — 줄 표마다 한 문장으로 읽는다. 기록 버전마다 배열 이름 → 줄(줄이 없으면 빈 목록) */
  Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> readMany(
      Collection<Map.Entry<RecordVersionKey, KindDefinition>> versions) {
    Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> result = new HashMap<>();
    Map<KindDefinition.LineArray, List<RecordVersionKey>> byArray = new LinkedHashMap<>();
    for (Map.Entry<RecordVersionKey, KindDefinition> entry : versions) {
      Map<String, List<Map<String, Object>>> arrays = new LinkedHashMap<>();
      for (KindDefinition.LineArray array : entry.getValue().arrays()) {
        arrays.put(array.name(), new ArrayList<>());
        byArray.computeIfAbsent(array, any -> new ArrayList<>()).add(entry.getKey());
      }
      result.put(entry.getKey(), arrays);
    }
    for (Map.Entry<KindDefinition.LineArray, List<RecordVersionKey>> entry : byArray.entrySet()) {
      KindDefinition.LineArray array = entry.getKey();
      KindDefinition.LineStore store = store(array);
      List<RecordVersionKey> keys = entry.getValue().stream().distinct().toList();
      for (LineRead row : mapper.linesOf(store.table(), store.idColumn(), order(store), keys)) {
        RecordVersionKey key = new RecordVersionKey(row.recordId(), row.version());
        Map<String, List<Map<String, Object>>> arrays = result.get(key);
        if (arrays != null) {
          Objects.requireNonNull(arrays.get(array.name())).add(line(array, row));
        }
      }
    }
    return result;
  }

  private static List<String> order(KindDefinition.LineStore store) {
    List<String> order = new ArrayList<>();
    if (store.order() != null) {
      store.order().forEach(key -> order.add(store.columns().get(key)));
    }
    return order;
  }

  private Map<String, Object> line(KindDefinition.LineArray array, LineRead row) {
    KindDefinition.LineStore store = store(array);
    Map<String, Object> raw = json.readValue(row.row(), new TypeReference<>() {});
    Map<String, Object> line = new LinkedHashMap<>();
    line.put(KindValidator.LINE_ID, row.lineId());
    for (KindDefinition.Field field : array.fields()) {
      Object value = raw.get(store.columns().get(field.key()));
      if (field.type().equals("code-list")) {
        line.put(field.key(), value instanceof List<?> list ? List.copyOf(list) : List.of());
      } else if (value != null) {
        line.put(field.key(), value);
      }
    }
    return line;
  }

  /** 기록 버전마다 배열 이름 → 줄 수(줄이 없으면 0) — 같은 표의 버전들을 한 번에 센다 */
  Map<RecordVersionKey, Map<String, Integer>> counts(
      Collection<Map.Entry<RecordVersionKey, KindDefinition>> versions) {
    Map<RecordVersionKey, Map<String, Integer>> result = new HashMap<>();
    Map<String, List<RecordVersionKey>> byTable = new LinkedHashMap<>();
    Map<String, List<String>> arraysByTableKey = new HashMap<>();
    for (Map.Entry<RecordVersionKey, KindDefinition> entry : versions) {
      Map<String, Integer> counts = new LinkedHashMap<>();
      for (KindDefinition.LineArray array : entry.getValue().arrays()) {
        counts.put(array.name(), 0);
        String table = store(array).table();
        byTable.computeIfAbsent(table, any -> new ArrayList<>()).add(entry.getKey());
        arraysByTableKey
            .computeIfAbsent(table + "|" + entry.getKey(), any -> new ArrayList<>())
            .add(array.name());
      }
      result.put(entry.getKey(), counts);
    }
    for (Map.Entry<String, List<RecordVersionKey>> table : byTable.entrySet()) {
      List<RecordVersionKey> keys = table.getValue().stream().distinct().toList();
      for (LineCount count : mapper.counts(table.getKey(), keys)) {
        RecordVersionKey key = new RecordVersionKey(count.recordId(), count.version());
        for (String name : arraysByTableKey.getOrDefault(table.getKey() + "|" + key, List.of())) {
          Objects.requireNonNull(result.get(key)).put(name, count.count());
        }
      }
    }
    return result;
  }

  private static @Nullable Object stored(@Nullable Object value) {
    if (value instanceof List<?> list) {
      return list.isEmpty() ? null : String.join(",", list.stream().map(String::valueOf).toList());
    }
    return value;
  }

  private static KindDefinition.LineStore store(KindDefinition.LineArray array) {
    return Objects.requireNonNull(array.store(), "줄 표가 없는 줄 배열 — 등록부가 막는다");
  }
}
