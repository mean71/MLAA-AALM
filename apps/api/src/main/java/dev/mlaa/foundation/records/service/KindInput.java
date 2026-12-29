package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * 쓰기 입력 준비 — 제목 · 처음 값 · 생략 글과 종류 정의의 칸 속성(서버가 채우는 칸 · 승인 전용 값 · 기본값 · 고칠 때 생략의 뜻). 검증 앞에서 값 묶음을
 * 만든다.
 */
@Component
final class KindInput {

  /** 기능 영역(요구사항 문서) */
  static final String AREA = "요구사항 문서";

  /** 요구 */
  static final String REQUIREMENT = "요구";

  static final String AREA_NO = "rg.no";
  static final String AREA_STATUS = "rg.status";

  /** 서버가 채우는 칸의 값 — 기록 번호 */
  static final String RECORD_NO = "record_no";

  /** 고칠 때 생략하면 기본값 */
  static final String OMIT_DEFAULT = "default";

  /** 고칠 때 생략하면 앞 판 값 */
  static final String OMIT_KEEP = "keep";

  /** 번호를 매기기 전 서버가 채우는 칸의 자리 값 — 검증은 자리 값으로 하고 번호를 매긴 뒤 다시 검증한다 */
  private static final String PLACEHOLDER = "-";

  static String title(@Nullable String title) {
    if (title == null || title.isBlank()) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/title", "제목이 필요합니다");
    }
    return title.strip();
  }

  /**
   * 새 기록의 값 묶음 — 칸 속성(정의의 칸 차례로 서버가 채우는 칸 · 승인 전용 값 거부, 이어 기본값) → 서버가 채우는 칸의 자리 값 → 처음 값. 칸 속성이 없는
   * 종류는 보낸 값 묶음 그대로(처음 값만)
   */
  @Nullable Map<String, Object> forCreate(
      KindDefinition definition, @Nullable Map<String, Object> given) {
    Map<String, Object> values = given;
    if (hasAttributes(definition)) {
      values = given == null ? new LinkedHashMap<>() : new LinkedHashMap<>(given);
      refuse(definition, values);
      for (KindDefinition.Field field : definition.fields()) {
        Object fallback = field.defaultValue();
        if (fallback != null && values.get(field.key()) == null) {
          values.put(field.key(), copy(fallback));
        }
      }
      for (KindDefinition.Field field : definition.fields()) {
        if (field.fill() != null) {
          values.put(field.key(), PLACEHOLDER);
        }
      }
    }
    return withInitial(definition, values);
  }

  /**
   * 번호를 매긴 값 묶음 — 서버가 채우는 칸이 있는 종류면 그 칸의 자리 값을 기록 번호로 바꾼 값 묶음(부르는 쪽이 다시 검증한다), 아니면 null
   *
   * @param values forCreate가 낸 값 묶음
   */
  @Nullable Map<String, Object> filled(
      KindDefinition definition, @Nullable Map<String, Object> values, String recordNo) {
    if (values == null || definition.fields().stream().noneMatch(f -> f.fill() != null)) {
      return null;
    }
    for (KindDefinition.Field field : definition.fields()) {
      if (RECORD_NO.equals(field.fill())) {
        values.put(field.key(), recordNo);
      }
    }
    return values;
  }

  /**
   * 값 묶음을 통째로 보낸 고치기 — 칸 속성(서버가 채우는 칸 · 승인 전용 값 거부, 이어 고칠 때 생략의 뜻, 서버가 채우는 칸은 앞 판 값). 칸 속성이 없는 종류는
   * 보낸 그대로(given). 앞 판 값(previous)은 필요할 때만 읽는다
   *
   * @param given 보낸 값 묶음
   * @param previous 앞 판의 값 묶음(줄 없이)
   */
  Map<String, Object> forValuesUpdate(
      KindDefinition definition,
      Map<String, Object> given,
      Supplier<Map<String, Object>> previous) {
    if (!hasAttributes(definition)) {
      return given;
    }
    Map<String, Object> values = new LinkedHashMap<>(given);
    refuse(definition, values);
    Map<String, Object> before = null;
    for (KindDefinition.Field field : definition.fields()) {
      String key = field.key();
      if (OMIT_DEFAULT.equals(field.onUpdateOmit()) && values.get(key) == null) {
        values.put(key, copy(Objects.requireNonNull(field.defaultValue())));
      }
      if (OMIT_KEEP.equals(field.onUpdateOmit()) && !values.containsKey(key)) {
        // 앞 판 값 그대로 — 앞 판에도 없으면 없는 채(미확인을 기본값으로 바꾸지 않는다)
        before = before == null ? previous.get() : before;
        Object kept = before.get(key);
        if (kept != null) {
          values.put(key, kept);
        }
      }
      if (field.fill() != null) {
        before = before == null ? previous.get() : before;
        values.put(key, before.get(key));
      }
    }
    return values;
  }

  /**
   * 칸 경로로 고친 값 묶음 — 서버가 채우는 칸이 바뀌었거나 승인 전용 값이 새로 들어왔으면 받지 않는다(그대로면 통과)
   *
   * @param applied 칸 경로 변경을 얹은 값 묶음
   * @param previous 얹기 전 값 묶음
   */
  void forChangesUpdate(
      KindDefinition definition, Map<String, Object> applied, Map<String, Object> previous) {
    for (KindDefinition.Field field : definition.fields()) {
      String key = field.key();
      if (field.fill() != null && !Objects.equals(applied.get(key), previous.get(key))) {
        throw MlaaException.field(
            ErrorCode.SCHEMA_VIOLATION, "/field_values/" + key, "번호는 서버가 매깁니다");
      }
      String approvalOnly = field.approvalOnly();
      if (approvalOnly != null
          && approvalOnly.equals(applied.get(key))
          && !approvalOnly.equals(previous.get(key))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + key, "승인은 사람 승인으로만 합니다");
      }
    }
  }

  /** 생략(null)이면 앞 값, JSON null이면 비움, 글이면 그 글(빈 글은 비움) — 글이 아니거나 너무 길면 422 */
  static @Nullable String optionalText(
      @Nullable JsonNode given, @Nullable String previous, String pointer, int max) {
    if (given == null) {
      return previous;
    }
    if (given.isNull()) {
      return null;
    }
    if (!given.isString()) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, pointer, "글이어야 합니다");
    }
    String text = given.asString();
    if (text.length() > max) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, pointer, "너무 깁니다(최대 " + max + "자)");
    }
    return blankToNull(text);
  }

  static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value;
  }

  /** 정의의 칸 차례로 — 서버가 채우는 칸은 열쇠가 있으면(값이 null이어도) 거부, 승인 전용 값은 그 값이면 거부 */
  private static void refuse(KindDefinition definition, Map<String, Object> values) {
    for (KindDefinition.Field field : definition.fields()) {
      String key = field.key();
      if (field.fill() != null && values.containsKey(key)) {
        throw MlaaException.field(
            ErrorCode.SCHEMA_VIOLATION, "/field_values/" + key, "번호는 서버가 매깁니다");
      }
      String approvalOnly = field.approvalOnly();
      if (approvalOnly != null && approvalOnly.equals(values.get(key))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + key, "승인은 사람 승인으로만 합니다");
      }
    }
  }

  private static boolean hasAttributes(KindDefinition definition) {
    return definition.fields().stream()
        .anyMatch(f ->
            f.fill() != null
                || f.approvalOnly() != null
                || f.defaultValue() != null
                || f.onUpdateOmit() != null);
  }

  /** 정의의 기본값은 여러 요청이 함께 읽는다 — 목록은 바꿀 수 없는 사본으로 넣는다 */
  private static Object copy(Object value) {
    return value instanceof List<?> list ? List.copyOf(list) : value;
  }

  /** 새 기록의 처음 값 — 종류 정의가 처음 값을 적은 칸은 서버가 넣는다(다른 값을 실어 보내면 받지 않는다) */
  private static @Nullable Map<String, Object> withInitial(
      KindDefinition definition, @Nullable Map<String, Object> given) {
    Map<String, Object> values = null;
    for (KindDefinition.Field field : definition.fields()) {
      String initial = field.initial();
      if (initial == null) {
        continue;
      }
      if (values == null) {
        values = given == null ? new LinkedHashMap<>() : new LinkedHashMap<>(given);
      }
      Object sent = values.get(field.key());
      if (sent != null && !initial.equals(sent)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + field.key(),
            "새 기록은 「" + initial + "」(으)로 시작합니다");
      }
      values.put(field.key(), initial);
    }
    return values == null ? given : values;
  }
}
