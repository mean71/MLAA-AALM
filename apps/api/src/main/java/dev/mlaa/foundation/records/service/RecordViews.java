package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.domain.RecordVersionKey;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 기록 보기 만들기 — 값 묶음에 머리 표 값을 붙이고, 줄 수나 줄을 싣는다. 여러 줄은 머리 표 · 줄 표마다 한 번씩 읽는다. 읽기 입구와 쓰기 입구가 같이 쓴다(요구
 * 목록은 줄 수 · 줄 · 머리 표 값을 미리 읽어 같은 보기를 만든다)
 */
@Component
final class RecordViews {

  private final KindRegistry kinds;
  private final LineStores lineStores;
  private final HeadStores headStores;
  private final JsonMapper json = JsonMapper.builder().build();

  RecordViews(KindRegistry kinds, LineStores lineStores, HeadStores headStores) {
    this.kinds = kinds;
    this.lineStores = lineStores;
    this.headStores = headStores;
  }

  RecordView view(RecordRow row, boolean withLines) {
    return view(row, withLines, null, null, headValues(List.of(row)));
  }

  // 요구 · 기능 영역 읽기를 기록 엔진 밖으로 옮긴 뒤 view · views만 남기고 좁힌다
  // (아래 넓은 면 — 미리 읽은 맵을 받는 view · key · lineCounts · headValues · lineSets · sizes)

  /** 기록 한 버전의 보기 — 미리 센 줄 수(counted)나 미리 읽은 줄(loaded)이 있으면 그것을 쓴다. 머리 표 값(heads)은 늘 미리 읽어 준다 */
  RecordView view(
      RecordRow row,
      boolean withLines,
      @Nullable Map<String, Integer> counted,
      @Nullable Map<String, List<Map<String, Object>>> loaded,
      Map<RecordVersionKey, Map<String, Object>> heads) {
    Map<String, Object> values =
        new LinkedHashMap<>(json.readValue(row.fieldValues(), new TypeReference<>() {}));
    KindDefinition definition = kinds.find(row.kind());
    if (definition != null) {
      // 머리 표가 있는 종류 — 머리 표의 값을 붙여 값 묶음 하나로 돌려준다
      values = HeadStores.merged(definition, key(row), values, heads);
    }
    Map<String, Integer> counts = new LinkedHashMap<>();
    if (definition != null) {
      for (KindDefinition.LineArray array : definition.arrays()) {
        if (withLines) {
          List<Map<String, Object>> lines =
              loaded != null
                  ? loaded.getOrDefault(array.name(), List.of())
                  : lineStores.read(array, row.id(), row.version());
          values.put(array.name(), lines);
          counts.put(array.name(), lines.size());
        } else if (counted != null) {
          counts.put(array.name(), counted.getOrDefault(array.name(), 0));
        }
      }
      if (!withLines && counted == null && !definition.arrays().isEmpty()) {
        counts.putAll(lineCounts(List.of(row)).getOrDefault(key(row), Map.of()));
      }
    }
    Integer approved = row.approvedVersion();
    String state = "초안";
    if (approved != null) {
      state = approved == row.latestVersion() ? "승인" : "승인 뒤 고침";
    }
    return new RecordView(
        row.id(),
        row.kind(),
        row.no(),
        row.title(),
        row.version(),
        approved,
        state,
        values,
        row.at(),
        row.accountId(),
        counts,
        row.description(),
        row.gitLink(),
        row.trashedAt(),
        row.trashedById());
  }

  static RecordVersionKey key(RecordRow row) {
    return new RecordVersionKey(row.id(), row.version());
  }

  /** 여러 기록 버전의 딸린 줄 수 — 줄 표마다 한 번씩 센다(그 종류에 줄 배열이 있을 때만 싣는다) */
  Map<RecordVersionKey, Map<String, Integer>> lineCounts(List<RecordRow> rows) {
    List<Map.Entry<RecordVersionKey, KindDefinition>> versions = new ArrayList<>();
    for (RecordRow row : rows) {
      KindDefinition definition = kinds.find(row.kind());
      if (definition != null && !definition.arrays().isEmpty()) {
        versions.add(Map.entry(key(row), definition));
      }
    }
    return versions.isEmpty() ? Map.of() : lineStores.counts(versions);
  }

  /** 여러 기록 버전의 머리 표 값 — 머리 표마다 한 번씩 읽는다(머리 표가 있는 종류만) */
  Map<RecordVersionKey, Map<String, Object>> headValues(List<RecordRow> rows) {
    List<Map.Entry<RecordVersionKey, KindDefinition>> versions = new ArrayList<>();
    for (RecordRow row : rows) {
      KindDefinition definition = kinds.find(row.kind());
      if (definition != null && definition.store() != null) {
        versions.add(Map.entry(key(row), definition));
      }
    }
    return versions.isEmpty() ? Map.of() : headStores.read(versions);
  }

  /** 여러 기록 버전의 딸린 줄 — 줄 표마다 한 번씩 읽는다 */
  Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> lineSets(List<RecordRow> rows) {
    List<Map.Entry<RecordVersionKey, KindDefinition>> versions = new ArrayList<>();
    for (RecordRow row : rows) {
      KindDefinition definition = kinds.find(row.kind());
      if (definition != null && !definition.arrays().isEmpty()) {
        versions.add(Map.entry(key(row), definition));
      }
    }
    return versions.isEmpty() ? Map.of() : lineStores.readMany(versions);
  }

  /** 읽은 줄에서 배열마다 줄 수 */
  static Map<RecordVersionKey, Map<String, Integer>> sizes(
      Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> loaded) {
    Map<RecordVersionKey, Map<String, Integer>> sizes = new LinkedHashMap<>();
    loaded.forEach((key, arrays) -> {
      Map<String, Integer> counts = new LinkedHashMap<>();
      arrays.forEach((name, lines) -> counts.put(name, lines.size()));
      sizes.put(key, counts);
    });
    return sizes;
  }

  /** 여러 줄의 보기 — 줄 수나 줄을 줄 표마다 한 번에 읽는다(쪽 크기만큼 질의하지 않는다) */
  List<RecordView> views(List<RecordRow> rows, boolean withLines) {
    Map<RecordVersionKey, Map<String, Object>> heads = headValues(rows);
    if (withLines) {
      Map<RecordVersionKey, Map<String, List<Map<String, Object>>>> lines = lineSets(rows);
      return rows.stream()
          .map(row -> view(row, true, null, lines.getOrDefault(key(row), Map.of()), heads))
          .toList();
    }
    Map<RecordVersionKey, Map<String, Integer>> counts = lineCounts(rows);
    return rows.stream()
        .map(row -> view(row, false, counts.getOrDefault(key(row), Map.of()), null, heads))
        .toList();
  }
}
