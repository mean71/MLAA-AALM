package dev.mlaa.reporting.docs.service;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.reporting.docs.api.DocumentViews;
import dev.mlaa.reporting.docs.domain.AreaLine;
import dev.mlaa.reporting.docs.domain.DocumentForm;
import dev.mlaa.reporting.docs.domain.FormRow;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Column;
import dev.mlaa.reporting.docs.dto.DocumentDtos.DocumentView;
import dev.mlaa.reporting.docs.dto.DocumentDtos.FieldPath;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Row;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Section;
import dev.mlaa.reporting.docs.dto.DocumentDtos.Source;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 문서 보기 — 양식 정의(종류 · 열 · 묶는 기준 · 머리 셈) 하나를 그 프로젝트의 지금 기록으로 그린다.
 *
 * <p>따로 저장한 사본이 아니다. 기록을 고친 뒤 다시 열면 고친 값이 보인다. 칸마다 그 값이 온 기록 · 버전 · 칸을 함께 싣고, 승인되지 않은 버전이 하나라도 들었으면
 * 검토본이다. 묶는 기준이 있으면 묶음 기록마다 절 하나(줄이 없는 묶음은 넣지 않는다, 싣는 상태만, 표지 상태의 묶음은 절 머리에 표지 — 실리면 검토본), 없으면 절
 * 하나. 요구사항 추적표(절마다 쪽 나누기) · 아키텍처 정의서(절 열둘의 원천이 절마다 다름)는 고유 계산이 있어 따로 그린다. 모르는 양식은 없는 것으로 답한다.
 */
@Service
public class DocumentService implements DocumentViews {

  private static final String NOT_SET = "미정";

  private final DocumentMapper mapper;
  private final AuthorizationPort permissions;
  private final DbScope scope;
  private final Clock clock;
  private final DocumentForms forms;
  private final Map<String, FormRows> suppliers = new LinkedHashMap<>();
  private final TraceDocument trace;
  private final TableSpecDocument tableSpec;
  private final ArchitectureDocument architecture;

  DocumentService(
      DocumentMapper mapper,
      AuthorizationPort permissions,
      DbScope scope,
      Clock clock,
      DocumentForms forms,
      List<FormRows> suppliers,
      TraceDocument trace,
      TableSpecDocument tableSpec,
      ArchitectureDocument architecture) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.scope = scope;
    this.clock = clock;
    this.forms = forms;
    suppliers.forEach(supplier -> this.suppliers.put(supplier.name(), supplier));
    this.trace = trace;
    this.tableSpec = tableSpec;
    this.architecture = architecture;
  }

  @Transactional(readOnly = true)
  public DocumentView view(CurrentAccount current, UUID projectId, String formName) {
    return view(current, projectId, formName, null, null);
  }

  /**
   * 양식 하나를 그린다. 요구사항 추적표는 절(기능 영역)마다 한 쪽씩 싣고, 절과 커서를 주면 그 절의 다음 쪽만 낸다.
   *
   * @param section 다음 쪽을 읽을 절
   * @param cursor 그 절의 next_cursor
   */
  @Override
  @Transactional(readOnly = true)
  public DocumentView view(
      CurrentAccount current,
      UUID projectId,
      String formName,
      @Nullable String section,
      @Nullable String cursor) {
    scope.organization(current.organizationId());
    String projectName = mapper.projectName(projectId);
    DocumentForm form = forms.find(formName);
    if (projectName == null
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)
        || (form == null
            && !formName.equals(TraceDocument.FORM)
            && !formName.equals(TableSpecDocument.FORM)
            && !formName.equals(ArchitectureDocument.FORM))) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (form == null && formName.equals(TableSpecDocument.FORM)) {
      return tableSpec.view(projectId, projectName, section, cursor);
    }
    if (form == null && formName.equals(ArchitectureDocument.FORM)) {
      return architecture.view(projectId, projectName);
    }
    if (form == null) {
      return trace.view(projectId, projectName, section, cursor);
    }
    FormRows supplier = suppliers.get(form.rows());
    if (supplier == null) {
      throw new IllegalStateException("양식의 줄 공급이 없다 — " + form.rows());
    }
    List<FormRow> lines = supplier.rows(projectId, form);
    List<Column> columns =
        form.columns().stream().map(column -> new Column(column.key(), column.title())).toList();
    List<Section> sections = new ArrayList<>();
    List<FormRow> shown = new ArrayList<>();
    boolean marked = false;
    DocumentForm.Group group = form.group();
    if (group == null) {
      // 줄이 많은 양식은 한 쪽씩 — 셈과 검토본 표지는 전체 줄로 낸다
      Integer pageSize = form.pageSize();
      int from = pageSize == null ? 0 : Math.min(offset(cursor), lines.size());
      int to = pageSize == null ? lines.size() : Math.min(from + pageSize, lines.size());
      List<Row> rows = lines.subList(from, to).stream().map(line -> row(form, line)).toList();
      shown.addAll(lines);
      if (!lines.isEmpty()) {
        sections.add(
            new Section(
                "all",
                form.title() + " (" + lines.size() + ")",
                1,
                "표",
                null,
                columns,
                rows,
                to < lines.size() ? String.valueOf(to) : null));
      }
      DocumentForm.Body body = form.body();
      if (body != null) {
        // 줄(기록)마다 글 절 하나 — 표와 같은 차례
        for (FormRow line : lines) {
          String name = line.cells().get("title");
          sections.add(
              new Section(
                  line.id().toString(),
                  name == null ? line.no() : line.no() + " " + name,
                  2,
                  "글",
                  bodyText(body, line),
                  null,
                  null,
                  null));
        }
      }
    } else {
      // 묶음 기록마다 절 하나 — 줄이 없는 묶음은 넣지 않고, 싣는 상태가 아닌 묶음은 그 줄과 함께 싣지 않는다
      for (AreaLine area : mapper.groups(projectId, group.kind(), group.statusField())) {
        String display = area.display();
        if (group.shown() != null && !group.shown().contains(display)) {
          continue;
        }
        List<Row> rows = new ArrayList<>();
        for (FormRow line : lines) {
          if (area.id().equals(line.groupId())) {
            rows.add(row(form, line));
            shown.add(line);
          }
        }
        if (rows.isEmpty()) {
          continue;
        }
        boolean mark = display.equals(group.mark());
        marked = marked || mark;
        String name = area.title() == null ? area.no() : area.title();
        sections.add(
            new Section(
                area.id().toString(),
                (mark ? "[" + display + "] " : "") + name + " (" + rows.size() + ")",
                1,
                "표",
                null,
                columns,
                rows,
                null));
      }
    }
    int approved = (int) shown.stream().filter(FormRow::approved).count();
    Map<String, Integer> summary = new LinkedHashMap<>();
    for (DocumentForm.Count count : form.summary()) {
      summary.put(count.label(), count(count.of(), shown, approved));
    }
    return new DocumentView(
        formName,
        form.title(),
        projectName,
        OffsetDateTime.now(clock),
        approved < shown.size() || marked,
        Map.of(),
        summary,
        sections,
        List.of());
  }

  /** 본문 — 토막마다 이름 한 줄과 값(없으면 빈 값의 글), 토막 사이는 한 줄 띈다 */
  private static String bodyText(DocumentForm.Body body, FormRow line) {
    StringBuilder text = new StringBuilder();
    for (DocumentForm.Part part : body.parts()) {
      String value = line.cells().get(part.key());
      if (!text.isEmpty()) {
        text.append("\n\n");
      }
      text.append(part.title())
          .append('\n')
          .append(
              value == null || value.isBlank()
                  ? (part.empty() == null ? NOT_SET : part.empty())
                  : value);
    }
    return text.toString();
  }

  private static int count(String of, List<FormRow> shown, int approved) {
    if (of.equals("rows")) {
      return shown.size();
    }
    if (of.equals("approved")) {
      return approved;
    }
    String key = of.substring("sum:".length());
    int sum = 0;
    for (FormRow line : shown) {
      String value = line.cells().get(key);
      if (value != null && !value.isBlank()) {
        sum += Integer.parseInt(value);
      }
    }
    return sum;
  }

  /** 다음 쪽 열쇠 — 앞에서 읽은 줄 수 */
  private static int offset(@Nullable String cursor) {
    if (cursor == null || cursor.isBlank()) {
      return 0;
    }
    try {
      return Math.max(0, Integer.parseInt(cursor));
    } catch (NumberFormatException e) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/cursor", "다음 쪽 열쇠가 맞지 않습니다");
    }
  }

  private static Row row(DocumentForm form, FormRow line) {
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    for (DocumentForm.Column column : form.columns()) {
      String value = line.cells().get(column.key());
      // 값이 있으면 칸과 원천을, 없으면 빈칸과 그 이유를 싣는다
      if (value == null || value.isBlank()) {
        cells.put(column.key(), "");
        empty.put(column.key(), column.empty() == null ? NOT_SET : column.empty());
        continue;
      }
      cells.put(column.key(), value);
      sources.put(
          column.key(),
          List.of(
              new Source(
                  line.id(),
                  line.kind(),
                  line.no(),
                  line.version(),
                  line.approved(),
                  path(column))));
    }
    return new Row(cells, sources, empty);
  }

  private static @Nullable FieldPath path(DocumentForm.Column column) {
    if (column.array() != null) {
      return new FieldPath(null, column.array());
    }
    return column.field() == null ? null : new FieldPath(column.field(), null);
  }
}
