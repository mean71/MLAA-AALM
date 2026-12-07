package dev.mlaa.reporting.docs.service;

import dev.mlaa.reporting.docs.domain.DocumentForm;
import dev.mlaa.reporting.docs.domain.FormRow;
import dev.mlaa.reporting.docs.domain.WorkLine;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 작업의 줄 공급 — 계층 순서(WBS 번호 순)로, 칸 값에 더해 계층 번호 · 담당 이름 · 연결된 요구 번호를 낸다. */
@Component
class WorkRows implements FormRows {

  private final DocumentMapper mapper;

  WorkRows(DocumentMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public String name() {
    return "작업";
  }

  @Override
  public List<FormRow> rows(UUID projectId, DocumentForm form) {
    List<FormRow> rows = new ArrayList<>();
    for (WorkLine line : mapper.works(projectId)) {
      Map<String, @Nullable String> cells = new LinkedHashMap<>();
      cells.put("wbs_no", line.wbsNo());
      cells.put("name", line.name());
      cells.put("level", line.level());
      cells.put("done", line.done());
      cells.put("assignee", line.assignee());
      cells.put("start_plan", line.startPlan());
      cells.put("due", line.due());
      cells.put("size", line.size());
      cells.put("requirements", line.requirements());
      rows.add(
          new FormRow(
              line.id(), form.kind(), line.no(), line.version(), line.approved(), null, cells));
    }
    return rows;
  }
}
