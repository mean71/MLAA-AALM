package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.dto.RecordDtos.DiffPath;
import dev.mlaa.foundation.records.dto.RecordDtos.Difference;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.jspecify.annotations.Nullable;

/**
 * 한 기록의 두 판 비교 — 머리의 칸(제목 · 설명 · Git 링크 · 값 묶음의 칸)은 칸마다, 줄 배열은 줄 ID로 짝지어 더함 · 지움 · 고침 · 옮김을 가른다.
 *
 * <p>줄 ID가 없는 배열(값 묶음 안의 목록 값)은 배열 전체를 한 칸으로 견준다.
 */
final class VersionDiff {

  static final String ADDED = "더함";
  static final String REMOVED = "지움";
  static final String CHANGED = "고침";
  static final String MOVED = "옮김";

  private VersionDiff() {}

  static List<Difference> between(RecordView from, RecordView to) {
    List<Difference> changes = new ArrayList<>();
    head(changes, "title", from.title(), to.title());
    head(changes, "description", from.description(), to.description());
    head(changes, "git_link", from.gitLink(), to.gitLink());
    Set<String> keys = new LinkedHashSet<>(from.fieldValues().keySet());
    keys.addAll(to.fieldValues().keySet());
    for (String key : keys) {
      Object before = from.fieldValues().get(key);
      Object after = to.fieldValues().get(key);
      List<Map<String, Object>> beforeLines = lines(before);
      List<Map<String, Object>> afterLines = lines(after);
      if (beforeLines != null && afterLines != null) {
        lines(changes, key, beforeLines, afterLines);
      } else {
        head(changes, key, before, after);
      }
    }
    return changes;
  }

  private static void head(
      List<Difference> changes, String field, @Nullable Object before, @Nullable Object after) {
    if (Objects.equals(before, after)) {
      return;
    }
    String kind = before == null ? ADDED : after == null ? REMOVED : CHANGED;
    changes.add(new Difference(new DiffPath(field, null, null), kind, before, after));
  }

  /** 줄 ID가 있는 줄의 배열이면 그 줄들, 아니면 null */
  private static @Nullable List<Map<String, Object>> lines(@Nullable Object value) {
    if (!(value instanceof List<?> list)) {
      return null;
    }
    List<Map<String, Object>> lines = new ArrayList<>();
    for (Object item : list) {
      if (!(item instanceof Map<?, ?> map)
          || !(map.get(KindValidator.LINE_ID) instanceof Integer)) {
        return null;
      }
      Map<String, Object> line = new LinkedHashMap<>();
      map.forEach((k, v) -> line.put(String.valueOf(k), v));
      lines.add(line);
    }
    return lines;
  }

  private static void lines(
      List<Difference> changes,
      String array,
      List<Map<String, Object>> before,
      List<Map<String, Object>> after) {
    Map<Integer, Integer> beforeAt = positions(before);
    Map<Integer, Integer> afterAt = positions(after);
    // 둘 다 있는 줄끼리의 차례 — 다른 줄이 더해지거나 지워진 것만으로는 옮김이 아니다
    List<Integer> keptBefore = new ArrayList<>();
    for (Map<String, Object> line : before) {
      Integer id = lineId(line);
      if (afterAt.containsKey(id)) {
        keptBefore.add(id);
      }
    }
    List<Integer> keptAfter = new ArrayList<>();
    for (Map<String, Object> line : after) {
      Integer id = lineId(line);
      if (beforeAt.containsKey(id)) {
        keptAfter.add(id);
      }
    }
    for (Map<String, Object> line : before) {
      Integer id = lineId(line);
      if (!afterAt.containsKey(id)) {
        changes.add(new Difference(new DiffPath(null, array, id), REMOVED, line, null));
      }
    }
    for (Map<String, Object> line : after) {
      Integer id = lineId(line);
      Integer at = beforeAt.get(id);
      if (at == null) {
        changes.add(new Difference(new DiffPath(null, array, id), ADDED, null, line));
        continue;
      }
      int oldOrder = keptBefore.indexOf(id);
      int newOrder = keptAfter.indexOf(id);
      if (oldOrder != newOrder) {
        changes.add(new Difference(new DiffPath(null, array, id), MOVED, oldOrder, newOrder));
      }
      Map<String, Object> old = before.get(at);
      Set<String> fields = new LinkedHashSet<>(old.keySet());
      fields.addAll(line.keySet());
      fields.remove(KindValidator.LINE_ID);
      for (String field : fields) {
        Object was = old.get(field);
        Object now = line.get(field);
        if (!Objects.equals(was, now)) {
          String kind = was == null ? ADDED : now == null ? REMOVED : CHANGED;
          changes.add(new Difference(new DiffPath(field, array, id), kind, was, now));
        }
      }
    }
  }

  private static Map<Integer, Integer> positions(List<Map<String, Object>> lines) {
    Map<Integer, Integer> at = new LinkedHashMap<>();
    for (int i = 0; i < lines.size(); i++) {
      at.put(lineId(lines.get(i)), i);
    }
    return at;
  }

  private static Integer lineId(Map<String, Object> line) {
    return (Integer) line.get(KindValidator.LINE_ID);
  }
}
