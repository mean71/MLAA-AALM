package dev.mlaa.alm.design.data.service;

import dev.mlaa.alm.design.data.mapper.DataDesignMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 색인의 고유 검사 — 컬럼이 하나 이상이고, 모두 그 색인의 테이블에 속한 컬럼이다. 쓰는 조회는 강제하지 않는다. */
@Component
class DataIndexChecks implements KindChecks {

  private static final String COLUMNS = "idxc_lines";

  private final DataDesignMapper mapper;

  DataIndexChecks(DataDesignMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public String kind() {
    return "색인";
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    // 머리의 칸만으로 볼 것은 없다 — 형 · 필수 · 코드 값 · 가리키는 테이블은 기록 엔진이 본다
  }

  @Override
  public Set<String> trashCheckedLineFields() {
    return Set.of("idc.col");
  }

  @Override
  public void checkWithLines(
      UUID projectId,
      @Nullable UUID recordId,
      Map<String, Object> values,
      Map<String, List<Map<String, Object>>> lines) {
    List<Map<String, Object>> columns = lines.getOrDefault(COLUMNS, List.of());
    if (columns.isEmpty()) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + COLUMNS, "컬럼을 하나 이상 고르세요");
    }
    UUID table = UUID.fromString(String.valueOf(values.get("idx.table")));
    ColumnLines.requireOfTable(
        COLUMNS, "idc.col", columns, mapper.columnIdsOfTable(projectId, table));
  }
}
