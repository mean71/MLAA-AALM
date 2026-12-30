package dev.mlaa.foundation.records;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.foundation.records.api.RecordHead;
import dev.mlaa.foundation.records.domain.RecordRow;
import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 공개 면의 머리 줄과 기록 줄은 칸 이름 · 형식 · 차례가 같다 — 한쪽에만 칸을 더하면 옮겨 담는 곳에서 값이 빠진다 */
class RecordHeadShapeTests {

  private static List<String> shape(Class<?> type) {
    return Arrays.stream(type.getRecordComponents())
        .map((RecordComponent c) -> c.getName() + ":" + c.getGenericType().getTypeName())
        .toList();
  }

  @Test
  void 머리_줄과_기록_줄의_칸이_같다() {
    assertThat(shape(RecordHead.class)).hasSize(17).isEqualTo(shape(RecordRow.class));
  }
}
