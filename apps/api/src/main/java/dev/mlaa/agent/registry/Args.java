package dev.mlaa.agent.registry;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/** 도구가 받은 인자 읽기 — 틀린 입력은 사람 길의 형식 오류와 같은 코드(422)로 거절한다 */
public final class Args {

  private static final JsonMapper MAPPER =
      JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();

  private final Map<String, Object> values;

  public Args(Map<String, Object> values) {
    this.values = values;
  }

  public Map<String, Object> raw() {
    return values;
  }

  /** 글 인자(없으면 null) */
  public @Nullable String text(String name) {
    Object value = values.get(name);
    if (value == null) {
      return null;
    }
    if (!(value instanceof String text)) {
      throw bad(name, "글이어야 합니다");
    }
    return text;
  }

  public UUID uuid(String name) {
    UUID value = uuidOrNull(name);
    if (value == null) {
      throw bad(name, "값이 필요합니다");
    }
    return value;
  }

  public @Nullable UUID uuidOrNull(String name) {
    String text = text(name);
    if (text == null || text.isBlank()) {
      return null;
    }
    try {
      return UUID.fromString(text);
    } catch (IllegalArgumentException e) {
      throw bad(name, "ID 모양이 아닙니다");
    }
  }

  public int integer(String name, int fallback) {
    Integer value = integerOrNull(name);
    return value == null ? fallback : value;
  }

  public int requiredInteger(String name) {
    Integer value = integerOrNull(name);
    if (value == null) {
      throw bad(name, "값이 필요합니다");
    }
    return value;
  }

  public @Nullable Integer integerOrNull(String name) {
    Object value = values.get(name);
    if (value == null) {
      return null;
    }
    if (value instanceof Integer i) {
      return i;
    }
    if (value instanceof Number n && n.doubleValue() == n.intValue()) {
      return n.intValue();
    }
    throw bad(name, "정수여야 합니다");
  }

  public boolean bool(String name, boolean fallback) {
    Object value = values.get(name);
    if (value == null) {
      return fallback;
    }
    if (value instanceof Boolean b) {
      return b;
    }
    throw bad(name, "참 · 거짓이어야 합니다");
  }

  /** 글 목록 인자(없으면 null) */
  public @Nullable List<String> strings(String name) {
    Object value = values.get(name);
    if (value == null) {
      return null;
    }
    if (!(value instanceof List<?> list)) {
      throw bad(name, "글 목록이어야 합니다");
    }
    List<String> result = new ArrayList<>();
    for (Object item : list) {
      if (!(item instanceof String text)) {
        throw bad(name, "글 목록이어야 합니다");
      }
      result.add(text);
    }
    return result;
  }

  /** 인자를 사람 길의 본문 형으로 바꾸고 같은 형식 검사를 한다 */
  public <T> T dto(Class<T> type, Validator validator) {
    return dto(values, type, validator);
  }

  /** 인자의 한 부분을 본문 형으로 */
  public <T> T dto(Map<String, Object> source, Class<T> type, Validator validator) {
    T dto;
    try {
      dto = MAPPER.convertValue(source, type);
    } catch (JacksonException e) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "입력 모양이 맞지 않습니다");
    }
    Set<ConstraintViolation<T>> violations = validator.validate(dto);
    if (!violations.isEmpty()) {
      List<String> fields = violations.stream().map(v -> v.getPropertyPath().toString()).toList();
      throw MlaaException.fields(ErrorCode.SCHEMA_VIOLATION, "입력 값이 형식에 맞지 않습니다", fields);
    }
    return dto;
  }

  /** 본문 형 가운데 한 칸 이름들만 남긴 인자 — 입력에 섞인 행위자 · 프로젝트 · 조직 칸을 버린다 */
  public Map<String, Object> only(Set<String> names) {
    Map<String, Object> kept = new java.util.LinkedHashMap<>();
    values.forEach((key, value) -> {
      if (names.contains(key)) {
        kept.put(key, value);
      }
    });
    return kept;
  }

  public static MlaaException bad(String field, String message) {
    return MlaaException.field(ErrorCode.SCHEMA_VIOLATION, field, message);
  }
}
