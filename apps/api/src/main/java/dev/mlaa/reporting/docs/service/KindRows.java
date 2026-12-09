package dev.mlaa.reporting.docs.service;

import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.reporting.docs.domain.DocumentForm;
import dev.mlaa.reporting.docs.domain.FormRow;
import dev.mlaa.reporting.docs.domain.RecordLine;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 종류의 칸만으로 그리는 줄 공급 — 어느 종류든 같다. 열쇠 no · title · version · state · updated_at은 기록의 값, 그 밖의 열쇠는 값
 * 묶음의 칸(여럿이면 가운뎃점으로 잇는다).
 */
@Component
class KindRows implements FormRows {

  private final DocumentMapper mapper;
  private final RecordAccess records;
  private final JsonMapper json = JsonMapper.builder().build();

  KindRows(DocumentMapper mapper, RecordAccess records) {
    this.mapper = mapper;
    this.records = records;
  }

  @Override
  public String name() {
    return "기록";
  }

  @Override
  public List<FormRow> rows(UUID projectId, DocumentForm form) {
    List<FormRow> rows = new ArrayList<>();
    DocumentForm.Group group = form.group();
    RecordAccess.HeadTable head = records.headTable(form.kind());
    for (RecordLine line :
        mapper.records(
            projectId,
            form.kind(),
            head == null ? null : head.table(),
            head == null ? null : head.columns())) {
      Map<String, Object> values = json.readValue(line.fieldValues(), new TypeReference<>() {});
      Map<String, @Nullable String> cells = new LinkedHashMap<>();
      for (DocumentForm.Column column : form.columns()) {
        cells.put(column.key(), cell(line, values, column.key()));
      }
      UUID groupId = null;
      if (group != null && values.get(group.field()) instanceof String id) {
        groupId = UUID.fromString(id);
      }
      rows.add(
          new FormRow(
              line.id(), line.kind(), line.no(), line.version(), line.approved(), groupId, cells));
    }
    return rows;
  }

  private static @Nullable String cell(RecordLine line, Map<String, Object> values, String key) {
    return switch (key) {
      case "no" -> line.no();
      case "title" -> line.title();
      case "version" -> String.valueOf(line.version());
      case "state" -> line.approved() ? "승인" : "초안";
      case "updated_at" -> line.at().format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
      default -> {
        Object value = values.get(key);
        if (value instanceof List<?> list) {
          yield list.isEmpty()
              ? null
              : String.join(" · ", list.stream().map(String::valueOf).toList());
        }
        yield value == null ? null : String.valueOf(value);
      }
    };
  }
}
