package dev.mlaa.alm.design.data.service;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** 색인 · 테이블 제약의 컬럼 줄 검사 — 줄은 그 테이블의 살아 있는 컬럼만 가리킨다. */
final class ColumnLines {

  private ColumnLines() {}

  static void requireOfTable(
      String array, String field, List<Map<String, Object>> lines, List<UUID> columnsOfTable) {
    Set<String> known = new HashSet<>();
    columnsOfTable.forEach(id -> known.add(id.toString()));
    for (int i = 0; i < lines.size(); i++) {
      Object value = lines.get(i).get(field);
      if (!(value instanceof String id) || !known.contains(id.toLowerCase(java.util.Locale.ROOT))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + array + "/" + i + "/" + field,
            "이 테이블의 컬럼이어야 합니다");
      }
    }
  }
}
