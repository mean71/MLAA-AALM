package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * 값 묶음을 종류 정의로 검증한다 — 형 · 필수 · 코드 값 · 모르는 칸. DB는 객체인지만 보므로 이 검증이 값의 유일한 관문이다.
 *
 * <p>줄 배열의 줄에는 종류 정의의 칸 말고 두 칸이 더 올 수 있다: line_id(이미 있는 줄)와 client_line_key(새 줄 — 화면이 붙인 임시 열쇠). 둘을
 * 함께 내면 받지 않는다. 서버가 번호를 매기는 줄 배열의 새 줄은 번호 칸을 비워 보낼 수 있다(저장할 때 매긴다).
 */
final class KindValidator {

  static final String LINE_ID = "line_id";
  static final String CLIENT_KEY = "client_line_key";
  private static final Pattern DAY_FORM = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");
  private static final Pattern UUID_FORM =
      Pattern.compile(
          "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

  /**
   * 검증한 값.
   *
   * @param scalars 값 묶음의 칸(줄 배열을 뺀 것)
   * @param lines 배열 이름 → 줄들
   */
  record Validated(Map<String, Object> scalars, Map<String, List<Map<String, Object>>> lines) {}

  private KindValidator() {}

  static Validated validate(KindDefinition definition, @Nullable Map<String, Object> values) {
    Map<String, Object> input = values == null ? Map.of() : values;
    Map<String, KindDefinition.LineArray> arrays = new LinkedHashMap<>();
    if (definition.lineArrays() != null) {
      definition.lineArrays().forEach(array -> arrays.put(array.name(), array));
    }
    Map<String, Object> scalarInput = new LinkedHashMap<>(input);
    arrays.keySet().forEach(scalarInput::remove);
    Map<String, Object> scalars =
        fields(definition.fields(), scalarInput, Set.of(), null, "/field_values/");
    Map<String, List<Map<String, Object>>> lines = new LinkedHashMap<>();
    for (KindDefinition.LineArray array : arrays.values()) {
      lines.put(array.name(), lines(array, input.get(array.name())));
    }
    for (KindDefinition.LineArray array : arrays.values()) {
      for (KindDefinition.LineRef ref : array.lineRefs()) {
        lineRef(array.name(), ref, lines);
      }
    }
    return new Validated(scalars, lines);
  }

  /** 같은 버전 안 줄 가리킴 — 가리킨 값이 대상 배열의 조건 맞는 줄의 열쇠여야 하고, 순환 검사면 사슬이 제자리로 돌아오지 않아야 한다 */
  private static void lineRef(
      String arrayName, KindDefinition.LineRef ref, Map<String, List<Map<String, Object>>> lines) {
    Map<String, String> where = ref.where() == null ? Map.of() : ref.where();
    Set<Object> keys = new HashSet<>();
    for (Map<String, Object> target : lines.getOrDefault(ref.array(), List.of())) {
      Object key = target.get(ref.key());
      if (key != null
          && where.entrySet().stream().allMatch(e -> e.getValue().equals(target.get(e.getKey())))) {
        keys.add(key);
      }
    }
    List<Map<String, Object>> own = lines.getOrDefault(arrayName, List.of());
    for (int i = 0; i < own.size(); i++) {
      Object value = own.get(i).get(ref.field());
      if (value != null && !keys.contains(value)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + arrayName + "/" + i + "/" + pointerPart(ref.field()),
            "같은 기록 안에 가리킨 번호의 줄이 없습니다"
                + (where.isEmpty() ? "" : "(" + String.join(" · ", where.values()) + ")"));
      }
    }
    if (!Boolean.TRUE.equals(ref.acyclic())) {
      return;
    }
    Map<Object, Object> up = new LinkedHashMap<>();
    own.forEach(line -> {
      if (line.get(ref.key()) != null && line.get(ref.field()) != null) {
        up.put(line.get(ref.key()), line.get(ref.field()));
      }
    });
    for (int i = 0; i < own.size(); i++) {
      Object start = own.get(i).get(ref.key());
      Object at = own.get(i).get(ref.field());
      for (int step = 0; at != null && step <= up.size(); step++) {
        if (at.equals(start)) {
          throw MlaaException.field(
              ErrorCode.VALUE_CHECK_FAILED,
              "/field_values/" + arrayName + "/" + i + "/" + pointerPart(ref.field()),
              "가리킴이 돌고 돌아 제자리로 옵니다");
        }
        at = up.get(at);
      }
    }
  }

  private static List<Map<String, Object>> lines(
      KindDefinition.LineArray array, @Nullable Object raw) {
    List<Map<String, Object>> result = new ArrayList<>();
    if (raw == null) {
      return result;
    }
    if (!(raw instanceof List<?> list)) {
      throw invalid("/field_values/" + array.name(), "줄의 목록이어야 합니다");
    }
    Set<String> seenUnique = new HashSet<>();
    Set<Object> seenIds = new HashSet<>();
    int index = 0;
    for (Object item : list) {
      String where = "/field_values/" + array.name() + "/" + index++ + "/";
      if (!(item instanceof Map<?, ?> map)) {
        throw invalid(where.substring(0, where.length() - 1), "줄은 칸의 묶음이어야 합니다");
      }
      Map<String, Object> line = new LinkedHashMap<>();
      map.forEach((key, value) -> line.put(String.valueOf(key), value));
      Object lineId = line.get(LINE_ID);
      Object clientKey = line.get(CLIENT_KEY);
      if (lineId != null && clientKey != null) {
        throw invalid(where + LINE_ID, "line_id와 client_line_key를 함께 낼 수 없습니다");
      }
      if (lineId != null && (!(lineId instanceof Integer) || !seenIds.add(lineId))) {
        throw invalid(where + LINE_ID, "line_id는 겹치지 않는 정수여야 합니다");
      }
      if (clientKey != null && !(clientKey instanceof String)) {
        throw invalid(where + CLIENT_KEY, "client_line_key는 글이어야 합니다");
      }
      // 서버가 매기는 번호 칸 — 새 줄은 비워 올 수 있다(저장할 때 매긴다)
      KindDefinition.LineNumber number = array.number();
      String numbered = number != null && lineId == null ? number.field() : null;
      Map<String, Object> checked =
          fields(array.fields(), line, Set.of(LINE_ID, CLIENT_KEY), numbered, where);
      if (lineId != null) {
        checked.put(LINE_ID, lineId);
      }
      if (clientKey != null) {
        checked.put(CLIENT_KEY, clientKey);
      }
      boolean numberPending = numbered != null && !checked.containsKey(numbered);
      if (array.unique() != null
          && !array.unique().isEmpty()
          && !(numberPending && array.unique().contains(numbered))) {
        StringBuilder key = new StringBuilder();
        array.unique().forEach(field -> key.append(checked.get(field)).append('\u0000'));
        if (!seenUnique.add(key.toString())) {
          throw invalid(where + pointerPart(array.unique().getFirst()), "값이 다른 줄과 겹칩니다");
        }
      }
      result.add(checked);
    }
    return result;
  }

  private static Map<String, Object> fields(
      List<KindDefinition.Field> fields,
      Map<String, Object> input,
      Set<String> extra,
      @Nullable String optional,
      String where) {
    Map<String, Object> result = new LinkedHashMap<>();
    Set<String> known = new HashSet<>(extra);
    for (KindDefinition.Field field : fields) {
      known.add(field.key());
      Object value = input.get(field.key());
      if (value == null || (value instanceof String text && text.isBlank())) {
        if (field.required() && !field.key().equals(optional)) {
          throw invalid(where + pointerPart(field.key()), "꼭 있어야 하는 값입니다");
        }
        continue;
      }
      result.put(field.key(), value(field, value, where));
    }
    for (String key : input.keySet()) {
      if (!known.contains(key)) {
        throw invalid(where + pointerPart(key), "이 종류에 없는 칸입니다");
      }
    }
    return result;
  }

  /**
   * 정의에 적힌 값 하나(기본값)를 저장할 때와 같은 개별 값 검사에 — 빈 글은 저장 때 없는 값으로 빠지므로 여기서 거부
   *
   * @throws MlaaException 칸 검사에 걸릴 때
   */
  static Object checkValue(KindDefinition.Field field, Object value) {
    if (value instanceof String text && text.isBlank()) {
      throw invalid(pointerPart(field.key()), "빈 글은 값이 아닙니다");
    }
    return value(field, value, "");
  }

  private static Object value(KindDefinition.Field field, Object value, String where) {
    String at = where + pointerPart(field.key());
    List<String> codes = field.values() == null ? List.of() : field.values();
    String type = field.type();
    if (type.equals("integer")) {
      if (!(value instanceof Integer number)) {
        throw invalid(at, "정수여야 합니다");
      }
      Integer min = field.min();
      if (min != null && number < min) {
        throw invalid(at, "너무 작습니다(" + min + " 이상)");
      }
      return value;
    }
    if (type.equals("id")) {
      if (!(value instanceof String id) || !UUID_FORM.matcher(id).matches()) {
        throw invalid(at, "기록의 ID여야 합니다");
      }
      return id.toLowerCase(Locale.ROOT);
    }
    if (type.equals("member")) {
      if (!(value instanceof String id) || !UUID_FORM.matcher(id).matches()) {
        throw invalid(at, "구성원의 ID여야 합니다");
      }
      return id.toLowerCase(Locale.ROOT);
    }
    if (type.equals("date")) {
      if (!(value instanceof String day) || !DAY_FORM.matcher(day).matches()) {
        throw invalid(at, "날짜(연-월-일)여야 합니다");
      }
      try {
        LocalDate.parse(day);
      } catch (DateTimeParseException e) {
        throw invalid(at, "없는 날짜입니다");
      }
      return day;
    }
    if (type.equals("code")) {
      if (!(value instanceof String code) || !codes.contains(code)) {
        throw invalid(at, "정해진 값 가운데 하나여야 합니다");
      }
      return value;
    }
    if (type.equals("code-list")) {
      if (!(value instanceof List<?> list) || !list.stream().allMatch(codes::contains)) {
        throw invalid(at, "정해진 값들만 받습니다");
      }
      if (Boolean.TRUE.equals(field.uniqueItems()) && new HashSet<>(list).size() != list.size()) {
        throw invalid(at, "같은 값을 두 번 받지 않습니다");
      }
      return List.copyOf(list);
    }
    if (type.equals("boolean")) {
      if (!(value instanceof Boolean)) {
        throw invalid(at, "참 · 거짓이어야 합니다");
      }
      return value;
    }
    if (!(value instanceof String text)) {
      throw invalid(at, "글이어야 합니다");
    }
    Integer max = field.max();
    if (max != null && text.length() > max) {
      throw invalid(at, "너무 깁니다(최대 " + max + "자)");
    }
    return text;
  }

  private static String pointerPart(String key) {
    return key.replace("~", "~0").replace("/", "~1");
  }

  private static MlaaException invalid(String field, String detail) {
    return MlaaException.field(ErrorCode.SCHEMA_VIOLATION, field, detail);
  }
}
