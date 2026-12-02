package dev.mlaa.foundation.records.domain;

import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 줄 표에 넣는 줄 하나 — 기록 · 버전 · 줄 ID와 칸 대응대로 놓인 값.
 *
 * @param recordId 기록
 * @param version 버전
 * @param lineId 줄 ID — 순서를 바꾸거나 표시 번호를 다시 매겨도 그대로다
 * @param values 표의 칸마다 값(칸 대응의 차례)
 */
public record StoredLine(UUID recordId, int version, int lineId, List<Value> values) {

  /**
   * 표의 칸 하나의 값.
   *
   * @param column 표의 칸 이름
   * @param type 줄 칸의 형(종류 정의의 형)
   * @param value 값(없으면 null — 코드 여럿은 쉼표로 이은 글)
   */
  public record Value(String column, String type, @Nullable Object value) {}
}
