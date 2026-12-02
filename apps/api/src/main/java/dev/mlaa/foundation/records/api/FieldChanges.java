package dev.mlaa.foundation.records.api;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import org.jspecify.annotations.Nullable;

/**
 * 「칸 경로 → 새 값」 변경 — 기록을 통째로 보내지 않고 바뀌는 칸만 보낼 때의 한 가지 꼴. 변경 요청과 여러 기록 한 처리가 같은 꼴을 쓴다.
 *
 * <p>경로는 머리의 칸(제목은 「title」), 줄의 칸(배열 · 줄 ID · 칸), 줄 하나(배열 · 줄 ID), 새 줄(배열 · 임시 열쇠), 배열 전체(배열)다. 새
 * 값이 비면 칸을 비우거나 줄을 뺀다.
 */
public final class FieldChanges {

  /** 제목을 가리키는 칸 이름 */
  public static final String TITLE = "title";

  private static final String LINE_ID = "line_id";
  private static final String CLIENT_KEY = "client_line_key";

  private FieldChanges() {}

  /**
   * 칸 경로.
   *
   * @param field 칸(줄의 칸이면 줄 안의 칸)
   * @param array 줄 배열
   * @param lineId 줄 ID(이미 있는 줄)
   * @param clientLineKey 새 줄의 임시 열쇠
   */
  public record Path(
      @Nullable String field,
      @Nullable String array,
      @Nullable Integer lineId,
      @Nullable String clientLineKey) {}

  /**
   * 바뀌는 칸 하나.
   *
   * @param path 칸 경로
   * @param newValue 새 값(비우면 칸을 비우거나 줄을 뺀다)
   */
  public record Change(Path path, @Nullable Object newValue) {}

  /**
   * 바뀐 값을 얹은 결과.
   *
   * @param title 제목
   * @param values 값 묶음
   */
  public record Applied(@Nullable String title, Map<String, Object> values) {}

  /**
   * 한 대상의 바뀌는 칸 — 경로 글 → 새 값. 같은 경로를 두 번 쓰거나, 줄 하나를 빼거나 통째로 바꾸면서 그 줄의 칸을 고치거나, 배열 전체를 바꾸면서 그 배열의 줄을
   * 건드리면 받지 않는다.
   */
  public static Map<String, @Nullable Object> keyed(List<Change> list) {
    Map<String, @Nullable Object> changes = new LinkedHashMap<>();
    for (Change change : list) {
      String key = key(change.path());
      if (changes.containsKey(key)) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "같은 칸을 두 번 넣을 수 없습니다");
      }
      changes.put(key, change.newValue());
    }
    Set<String> wholeLines = new HashSet<>();
    Set<String> wholeArrays = new HashSet<>();
    for (String key : changes.keySet()) {
      Path path = parse(key);
      if (path.array() != null && path.field() == null) {
        if (path.lineId() != null) {
          wholeLines.add(path.array() + "#" + path.lineId());
        } else if (path.clientLineKey() == null) {
          wholeArrays.add(path.array());
        }
      }
    }
    for (String key : changes.keySet()) {
      Path path = parse(key);
      String array = path.array();
      if (array == null) {
        continue;
      }
      boolean lineField = path.field() != null && path.lineId() != null;
      boolean underWholeArray =
          wholeArrays.contains(array) && (path.lineId() != null || path.clientLineKey() != null);
      if ((lineField && wholeLines.contains(array + "#" + path.lineId())) || underWholeArray) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "빼거나 통째로 바꾸는 줄의 칸을 함께 고칠 수 없습니다");
      }
    }
    return changes;
  }

  /**
   * 글로 적은 칸 경로 — 머리의 칸 「속성」, 줄의 칸 「배열#줄 ID#속성」, 줄 하나 「배열#줄 ID#」, 새 줄 「배열#+임시 열쇠#」, 배열 전체 「배열##」(#은
   * 속성 이름 · 배열 이름 · 임시 열쇠에 쓰지 않는 글자다).
   */
  public static String key(Path path) {
    String field = path.field();
    String array = path.array();
    Integer lineId = path.lineId();
    String key = path.clientLineKey();
    boolean valid;
    if (array == null) {
      valid = field != null && lineId == null && key == null;
    } else if (lineId != null) {
      valid = key == null;
    } else {
      // 새 줄 · 배열 전체는 줄을 통째로 가리킨다 — 칸 이름을 함께 쓰지 않는다
      valid = field == null;
    }
    if (!valid
        || (field != null && field.contains("#"))
        || (array != null && array.contains("#"))
        || (key != null && key.contains("#"))) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "칸 경로가 맞지 않습니다");
    }
    if (array == null) {
      return Objects.requireNonNull(field);
    }
    String line = lineId != null ? String.valueOf(lineId) : key != null ? "+" + key : "";
    return array + "#" + line + "#" + (field == null ? "" : field);
  }

  /** 경로 글을 경로로 */
  public static Path parse(String field) {
    String[] parts = field.split("#", -1);
    if (parts.length != 3) {
      return new Path(field, null, null, null);
    }
    String line = parts[1];
    String name = parts[2].isEmpty() ? null : parts[2];
    if (line.startsWith("+")) {
      return new Path(name, parts[0], null, line.substring(1));
    }
    return new Path(name, parts[0], line.isEmpty() ? null : Integer.valueOf(line), null);
  }

  /**
   * 기록의 지금 값에 바뀌는 칸을 얹는다. 줄의 칸은 그 줄 ID의 줄에만(없는 줄이면 받지 않는다), 줄 하나는 빼거나(새 값 비움) 통째로 바꾸고, 새 줄은 배열 끝에
   * 임시 열쇠 차례로 붙인다(새 줄 ID는 기록 엔진이 매긴다).
   */
  public static Applied apply(
      @Nullable String currentTitle,
      Map<String, Object> currentValues,
      Map<String, @Nullable Object> changes) {
    String title = currentTitle;
    Map<String, Object> values = new LinkedHashMap<>(currentValues);
    Map<String, Map<String, Object>> added = new TreeMap<>();
    for (Map.Entry<String, @Nullable Object> change : changes.entrySet()) {
      Path path = parse(change.getKey());
      Object value = change.getValue();
      String array = path.array();
      String field = path.field();
      Integer lineId = path.lineId();
      String key = path.clientLineKey();
      if (array == null) {
        if (TITLE.equals(field)) {
          title = value == null ? null : String.valueOf(value);
        } else if (field != null) {
          put(values, field, value);
        }
      } else if (key != null) {
        if (!(value instanceof Map<?, ?> map)) {
          throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "더하는 줄은 줄 전체를 값으로 보냅니다");
        }
        Map<String, Object> line = copy(map);
        line.remove(LINE_ID);
        line.put(CLIENT_KEY, key);
        added.put(array + "#" + key, line);
      } else if (lineId == null) {
        put(values, array, value);
      } else if (field == null) {
        replaceLine(values, array, lineId, value);
      } else {
        put(line(values, array, lineId), field, value);
      }
    }
    for (Map.Entry<String, Map<String, Object>> entry : added.entrySet()) {
      String array = entry.getKey().substring(0, entry.getKey().indexOf('#'));
      List<Object> copy =
          values.get(array) instanceof List<?> list ? new ArrayList<>(list) : new ArrayList<>();
      copy.add(entry.getValue());
      values.put(array, copy);
    }
    return new Applied(title, values);
  }

  /** 그 경로의 지금 값 — 줄 하나면 그 줄 전체, 새 줄이면 없음, 배열 전체면 그 배열 */
  public static @Nullable Object read(
      @Nullable String title, Map<String, Object> values, Path path) {
    String array = path.array();
    String field = path.field();
    Integer lineId = path.lineId();
    if (array == null) {
      return TITLE.equals(field) ? title : values.get(field);
    }
    if (path.clientLineKey() != null) {
      return null;
    }
    if (lineId == null) {
      return values.get(array);
    }
    if (values.get(array) instanceof List<?> list) {
      for (Object item : list) {
        if (item instanceof Map<?, ?> map && lineId.equals(map.get(LINE_ID))) {
          return field == null ? map : map.get(field);
        }
      }
    }
    return null;
  }

  private static Map<String, Object> copy(Map<?, ?> map) {
    Map<String, Object> line = new LinkedHashMap<>();
    map.forEach((key, value) -> line.put(String.valueOf(key), value));
    return line;
  }

  private static void put(Map<String, Object> target, String field, @Nullable Object value) {
    if (value == null) {
      target.remove(field);
    } else {
      target.put(field, value);
    }
  }

  /** 그 배열에서 그 줄 ID의 줄을 빼거나(값 비움) 새 묶음으로 통째로 바꾼다 — 줄 ID는 그대로 */
  private static void replaceLine(
      Map<String, Object> values, String array, Integer lineId, @Nullable Object value) {
    if (value != null && !(value instanceof Map<?, ?>)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "줄을 바꿀 때는 줄 전체를 값으로 보냅니다");
    }
    if (values.get(array) instanceof List<?> list) {
      List<Object> copy = new ArrayList<>(list);
      for (int i = 0; i < copy.size(); i++) {
        if (copy.get(i) instanceof Map<?, ?> map && lineId.equals(map.get(LINE_ID))) {
          if (value instanceof Map<?, ?> next) {
            Map<String, Object> line = copy(next);
            line.remove(CLIENT_KEY);
            line.put(LINE_ID, lineId);
            copy.set(i, line);
          } else {
            copy.remove(i);
          }
          values.put(array, copy);
          return;
        }
      }
    }
    throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "바꾸려는 줄이 없습니다");
  }

  /** 그 배열에서 그 줄 ID의 줄을 찾아, 고칠 수 있는 사본으로 바꿔 끼우고 돌려준다 */
  private static Map<String, Object> line(
      Map<String, Object> values, String array, Integer lineId) {
    if (values.get(array) instanceof List<?> list) {
      List<Object> copy = new ArrayList<>(list);
      for (int i = 0; i < copy.size(); i++) {
        if (copy.get(i) instanceof Map<?, ?> map && lineId.equals(map.get(LINE_ID))) {
          Map<String, Object> line = copy(map);
          copy.set(i, line);
          values.put(array, copy);
          return line;
        }
      }
    }
    throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "바꾸려는 줄이 없습니다");
  }
}
