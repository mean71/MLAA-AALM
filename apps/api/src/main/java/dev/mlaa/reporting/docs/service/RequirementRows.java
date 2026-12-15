package dev.mlaa.reporting.docs.service;

import dev.mlaa.reporting.docs.domain.DocumentForm;
import dev.mlaa.reporting.docs.domain.FormRow;
import dev.mlaa.reporting.docs.domain.RequirementLine;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 요구의 줄 공급 — 칸 값에 더해 요구 고유 계산(줄의 중요도 · 우선순위 · 수용 기준 수 · 열린 변경 요청 수 · 재확인 대상 수 · 적용 분야)을 낸다. 작업 ·
 * 결정은 아직 이어진 것이 없어 비운다.
 */
@Component
class RequirementRows implements FormRows {

  private final DocumentMapper mapper;

  RequirementRows(DocumentMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public String name() {
    return "요구";
  }

  @Override
  public List<FormRow> rows(UUID projectId, DocumentForm form) {
    List<FormRow> rows = new ArrayList<>();
    for (RequirementLine line : mapper.requirements(projectId)) {
      Map<String, @Nullable String> cells = new LinkedHashMap<>();
      cells.put("no", line.no());
      cells.put("title", line.title());
      cells.put("class", line.requirementClass());
      cells.put("domain", line.domain());
      cells.put("moscow", line.moscow());
      cells.put("release", line.release());
      cells.put("status", line.display());
      cells.put("version", String.valueOf(line.version()));
      cells.put("criteria", String.valueOf(line.criteria()));
      cells.put("tasks", null);
      cells.put("decisions", null);
      cells.put("open_change_requests", String.valueOf(line.openChangeRequests()));
      cells.put("stale_links", String.valueOf(line.staleLinks()));
      cells.put("updated_at", line.at().format(DateTimeFormatter.ISO_OFFSET_DATE_TIME));
      rows.add(
          new FormRow(
              line.id(),
              form.kind(),
              line.no(),
              line.version(),
              line.approved(),
              line.areaId(),
              cells));
    }
    return rows;
  }
}
