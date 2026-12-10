package dev.mlaa.alm.design.architecture.service;

import dev.mlaa.alm.design.architecture.domain.ArchitectureRecordRow;
import dev.mlaa.alm.design.architecture.mapper.ArchitectureMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 아키텍처 요소의 고유 검사 — 기술 선택(요소 종류 「기술」)의 칸. 선택 상태는 꼭 있고, 해당 없음은 까닭이 있어야 하며, 표준 항목은 항목표의 번호만 받고, 버전을 적는
 * 항목을 정함 · 조건부로 두면 버전이 있어야 한다. 그 밖의 요소 종류는 기술 선택의 칸을 받지 않는다.
 */
@Component
class TechSelectionChecks implements KindChecks {

  static final String TECH = "기술";
  private static final List<String> ONLY_TECH =
      List.of(
          "ael.std_item",
          "ael.sel_state",
          "ael.na_reason",
          "ael.stage",
          "ael.icon",
          "ael.tech_ver",
          "ael.pin",
          "ael.eol",
          "ael.license");
  private static final TypeReference<Map<String, Object>> VALUES = new TypeReference<>() {};

  private final TechCatalog catalog;
  private final ArchitectureMapper mapper;
  private final JsonMapper json = JsonMapper.builder().build();

  TechSelectionChecks(TechCatalog catalog, ArchitectureMapper mapper) {
    this.catalog = catalog;
    this.mapper = mapper;
  }

  @Override
  public String kind() {
    return "아키텍처 요소";
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    if (!TECH.equals(values.get("ael.kind"))) {
      for (String key : ONLY_TECH) {
        if (!blank(values.get(key))) {
          throw fail(key, "요소 종류가 「기술」일 때만 적습니다");
        }
      }
      return;
    }
    Object state = values.get("ael.sel_state");
    if (blank(state)) {
      throw fail("ael.sel_state", "선택 상태를 골라 주세요");
    }
    if ("해당 없음".equals(state) && blank(values.get("ael.na_reason"))) {
      throw fail("ael.na_reason", "해당 없음의 까닭을 적어 주세요");
    }
    if (values.get("ael.parent") instanceof String parent && !parent.isBlank()) {
      requireContainer(projectId, parent);
    }
    if (blank(values.get("ael.std_item"))) {
      return;
    }
    TechCatalog.Item item = catalog.item(String.valueOf(values.get("ael.std_item")));
    if (item == null) {
      throw fail("ael.std_item", "표준 항목표에 없는 항목입니다");
    }
    boolean chosen = "정함".equals(state) || "조건부".equals(state);
    if (chosen && blank(values.get("ael.tech_ver")) && needsVersion(projectId, item)) {
      throw fail("ael.tech_ver", "버전을 적는 항목입니다 — 버전을 적어 주세요");
    }
  }

  private void requireContainer(UUID projectId, String parent) {
    for (ArchitectureRecordRow row : mapper.records(projectId, "아키텍처 요소")) {
      if (row.id().toString().equals(parent)) {
        if ("컨테이너".equals(values(row).get("ael.kind"))) {
          return;
        }
        break;
      }
    }
    throw fail("ael.parent", "적용 앱은 컨테이너를 고릅니다");
  }

  /** 항목표가 버전을 요구하거나, 「버전도 필수」 규칙의 조건 항목에 값이 있어 따라온 것 */
  private boolean needsVersion(UUID projectId, TechCatalog.Item item) {
    if (item.versionRequired()) {
      return true;
    }
    List<Map<String, Object>> others =
        mapper.records(projectId, "아키텍처 요소").stream().map(this::values).toList();
    return catalog.table().rules().stream()
        .filter(rule -> rule.versionRequired() && rule.then().contains(item.id()))
        .anyMatch(rule ->
            others.stream()
                .anyMatch(v ->
                    TECH.equals(v.get("ael.kind"))
                        && ("정함".equals(v.get("ael.sel_state"))
                            || "조건부".equals(v.get("ael.sel_state")))
                        && rule.items().contains(String.valueOf(v.get("ael.std_item")))));
  }

  private Map<String, Object> values(ArchitectureRecordRow row) {
    return json.readValue(row.fieldValues(), VALUES);
  }

  private static boolean blank(@Nullable Object value) {
    return value == null || value.toString().isBlank();
  }

  private static MlaaException fail(String key, String message) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + key, message);
  }
}
