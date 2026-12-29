package dev.mlaa.alm.design.data.service;

import dev.mlaa.alm.design.data.mapper.DataDesignMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.ProjectLockPort;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 테이블 제약의 고유 검사.
 *
 * <ul>
 *   <li>기본 키 · 유일 키는 컬럼이 하나 이상이고 식이 없다. CHECK는 식이 있다
 *   <li>컬럼은 그 제약의 테이블에 속한 컬럼만
 *   <li>기본 키는 테이블마다 하나, 제약 이름은 테이블 안에서 겹치지 않는다(휴지통의 것은 세지 않음) — 프로젝트를 잠그고 본다
 * </ul>
 */
@Component
class TableConstraintChecks implements KindChecks {

  private static final String COLUMNS = "tcnc_lines";
  private static final String TABLE = "tcn.table";
  private static final String KIND = "tcn.kind";
  private static final String NAME = "tcn.pname";
  private static final String EXPRESSION = "tcn.expr";
  private static final String PRIMARY = "기본 키";
  private static final String CHECK = "CHECK";

  private final DataDesignMapper mapper;
  private final ProjectLockPort projects;

  TableConstraintChecks(DataDesignMapper mapper, ProjectLockPort projects) {
    this.mapper = mapper;
    this.projects = projects;
  }

  @Override
  public String kind() {
    return "테이블 제약";
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    boolean expression = values.get(EXPRESSION) instanceof String text && !text.isBlank();
    boolean isCheck = CHECK.equals(values.get(KIND));
    if (isCheck && !expression) {
      throw field(EXPRESSION, "CHECK에는 식을 적습니다");
    }
    if (!isCheck && expression) {
      throw field(EXPRESSION, "식은 CHECK에만 적습니다");
    }
    UUID table = UUID.fromString(String.valueOf(values.get(TABLE)));
    projects.lock(projectId);
    if (PRIMARY.equals(values.get(KIND))) {
      String other = mapper.conflictingConstraint(projectId, table, recordId, PRIMARY, null);
      if (other != null) {
        throw field(KIND, "이 테이블에는 기본 키가 이미 있습니다 — " + other);
      }
    }
    if (values.get(NAME) instanceof String name && !name.isBlank()) {
      String other = mapper.conflictingConstraint(projectId, table, recordId, null, name);
      if (other != null) {
        throw field(NAME, "이 테이블의 다른 제약이 같은 이름을 씁니다 — " + other);
      }
    }
  }

  @Override
  public Set<String> trashCheckedLineFields() {
    return Set.of("tcc.col");
  }

  @Override
  public void checkWithLines(
      UUID projectId,
      @Nullable UUID recordId,
      Map<String, Object> values,
      Map<String, List<Map<String, Object>>> lines) {
    List<Map<String, Object>> columns = lines.getOrDefault(COLUMNS, List.of());
    if (columns.isEmpty() && !CHECK.equals(values.get(KIND))) {
      throw field(COLUMNS, "컬럼을 하나 이상 고르세요");
    }
    UUID table = UUID.fromString(String.valueOf(values.get(TABLE)));
    ColumnLines.requireOfTable(
        COLUMNS, "tcc.col", columns, mapper.columnIdsOfTable(projectId, table));
  }

  private static MlaaException field(String key, String message) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + key, message);
  }
}
