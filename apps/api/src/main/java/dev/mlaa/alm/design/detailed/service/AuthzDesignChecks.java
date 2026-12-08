package dev.mlaa.alm.design.detailed.service;

import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 권한 설계의 고유 검사 — 셀마다 ① 행위는 같은 버전의 행위 ID ② 역할은 「*」(모든 역할)이거나 같은 버전의 역할 ID ③ 값이 「조건」이면 조건 글이 있어야 한다.
 * ①③은 DB에도 같은 규칙(외래 키 · CHECK)이 있지만 저장 전에 그 칸을 짚어 알린다. ②는 「*」 때문에 DB가 외래 키로 지킬 수 없어 여기서만 본다.
 */
@Component
class AuthzDesignChecks implements KindChecks {

  static final String KIND = "권한 설계";
  private static final String CELLS = "azc_lines";
  private static final String ROLES = "azr_lines";
  private static final String ACTIONS = "aza_lines";
  private static final String ALL_ROLES = "*";

  @Override
  public String kind() {
    return KIND;
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    // 칸(줄 밖)에는 얽힌 규칙이 없다
  }

  @Override
  public void checkLines(
      UUID projectId, @Nullable UUID recordId, Map<String, List<Map<String, Object>>> lines) {
    Set<Object> roles = ids(lines, ROLES, "azr.id");
    Set<Object> actions = ids(lines, ACTIONS, "aza.id");
    List<Map<String, Object>> cells = lines.getOrDefault(CELLS, List.of());
    for (int i = 0; i < cells.size(); i++) {
      Map<String, Object> cell = cells.get(i);
      if (!actions.contains(cell.get("azc.action"))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + CELLS + "/" + i + "/azc.action",
            "셀의 행위는 이 권한 설계의 행위 가운데 하나여야 합니다");
      }
      Object role = cell.get("azc.role");
      if (!ALL_ROLES.equals(role) && !roles.contains(role)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + CELLS + "/" + i + "/azc.role",
            "셀의 역할은 「*」(모든 역할)이거나 이 권한 설계의 역할 가운데 하나여야 합니다");
      }
      if ("조건".equals(cell.get("azc.value"))
          && !(cell.get("azc.rule") instanceof String rule && !rule.isBlank())) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + CELLS + "/" + i + "/azc.rule",
            "값이 「조건」인 셀은 조건 글을 적어야 합니다");
      }
    }
  }

  private static Set<Object> ids(
      Map<String, List<Map<String, Object>>> lines, String array, String key) {
    Set<Object> ids = new HashSet<>();
    for (Map<String, Object> line : lines.getOrDefault(array, List.of())) {
      ids.add(line.get(key));
    }
    return ids;
  }
}
