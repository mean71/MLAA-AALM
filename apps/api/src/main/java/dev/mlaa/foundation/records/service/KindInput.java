package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/** 쓰기 입력 준비 — 제목 · 처음 값 · 생략 글과 종류별 입력 칸(요구 · 기능 영역). 검증 앞에서 값 묶음을 만든다 */
@Component
final class KindInput {

  /** 기능 영역(요구사항 문서) — 번호는 서버가 매기고, 상태 승인은 사람 승인으로만 */
  static final String AREA = "요구사항 문서";

  /** 요구 — 적용 분야(코드 여럿)와 드라이버 지정(사람이 고르는 독립 값) */
  static final String REQUIREMENT = "요구";

  static final String AREA_NO = "rg.no";
  static final String AREA_STATUS = "rg.status";

  private static final String QUALITY_AREAS = "rqa.area";
  private static final String DRIVER = "req.driver";

  static String title(@Nullable String title) {
    if (title == null || title.isBlank()) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/title", "제목이 필요합니다");
    }
    return title.strip();
  }

  /** 새 기록의 값 묶음 — 종류별 입력 칸, 이어 처음 값. 서버가 번호를 매기는 종류는 번호 칸에 자리 값을 둔다(검증은 자리 값으로) */
  @Nullable Map<String, Object> forCreate(
      KindDefinition definition, @Nullable Map<String, Object> given) {
    Map<String, Object> values = given;
    if (definition.kind().equals(REQUIREMENT)) {
      // 분야 생략 = 없음(빈 목록), 드라이버 생략 = 아니오
      values = requirementInput(definition, given);
      if (hasField(definition, DRIVER)) {
        values.putIfAbsent(DRIVER, false);
      }
    }
    if (definition.kind().equals(AREA)) {
      // 번호는 서버가 매긴다 — 검증은 자리 값으로 하고 저장 직전에 기록 번호로 바꾼다
      values = areaInput(given, true);
      values.put(AREA_NO, "-");
    }
    return withInitial(definition, values);
  }

  /**
   * 번호를 매긴 값 묶음 — 서버가 번호를 매기는 종류면 번호 칸의 자리 값을 기록 번호로 바꾼 값 묶음(부르는 쪽이 다시 검증한다), 아니면 null
   *
   * @param values forCreate가 낸 값 묶음
   */
  @Nullable Map<String, Object> filled(
      KindDefinition definition, @Nullable Map<String, Object> values, String recordNo) {
    if (!definition.kind().equals(AREA) || values == null) {
      return null;
    }
    values.put(AREA_NO, recordNo);
    return values;
  }

  /**
   * 값 묶음을 통째로 보낸 고치기의 종류별 입력 칸 — 그 밖의 종류는 보낸 그대로(given). 앞 판 값(previous)은 필요할 때만 읽는다
   *
   * @param given 보낸 값 묶음
   * @param previous 앞 판의 값 묶음(줄 없이)
   */
  Map<String, Object> forValuesUpdate(
      KindDefinition definition,
      Map<String, Object> given,
      Supplier<Map<String, Object>> previous) {
    Map<String, Object> values = given;
    if (definition.kind().equals(REQUIREMENT)) {
      values = requirementInput(definition, given);
      // 드라이버 지정 생략 = 앞 버전 값 그대로 — 앞 버전에도 없으면 없는 채(미확인을 아니오로 바꾸지 않는다)
      if (hasField(definition, DRIVER) && !values.containsKey(DRIVER)) {
        Object kept = previous.get().get(DRIVER);
        if (kept != null) {
          values.put(DRIVER, kept);
        }
      }
    }
    if (definition.kind().equals(AREA)) {
      Map<String, Object> area = areaInput(given, false);
      area.put(AREA_NO, previous.get().get(AREA_NO));
      values = area;
    }
    return values;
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

  /**
   * 기능 영역의 입력 칸 — 번호(rg.no)는 받지 않고(422 schema_violation), 상태 승인은 사람 승인으로만(422 value_check_failed).
   * 만들 때 상태를 생략하면 후보.
   */
  private static Map<String, Object> areaInput(
      @Nullable Map<String, Object> given, boolean creating) {
    Map<String, Object> values = given == null ? new LinkedHashMap<>() : new LinkedHashMap<>(given);
    if (values.containsKey(AREA_NO)) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/field_values/" + AREA_NO, "번호는 서버가 매깁니다");
    }
    if ("승인".equals(values.get(AREA_STATUS))) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + AREA_STATUS, "승인은 사람 승인으로만 합니다");
    }
    if (creating) {
      values.putIfAbsent(AREA_STATUS, "후보");
    }
    return values;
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

  /** 요구의 입력 칸 — 적용 분야를 생략하면 빈 목록 */
  private static Map<String, Object> requirementInput(
      KindDefinition definition, @Nullable Map<String, Object> given) {
    Map<String, Object> values = given == null ? new LinkedHashMap<>() : new LinkedHashMap<>(given);
    if (hasField(definition, QUALITY_AREAS)) {
      values.putIfAbsent(QUALITY_AREAS, List.of());
    }
    return values;
  }

  private static boolean hasField(KindDefinition definition, String key) {
    return definition.fields().stream().anyMatch(field -> field.key().equals(key));
  }
}
