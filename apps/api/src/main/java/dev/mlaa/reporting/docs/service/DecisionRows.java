package dev.mlaa.reporting.docs.service;

import dev.mlaa.reporting.docs.domain.DecisionLine;
import dev.mlaa.reporting.docs.domain.DocumentForm;
import dev.mlaa.reporting.docs.domain.FormRow;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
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
 * 의사결정 관리대장의 줄 공급 — 결정마다 한 줄(번호 순). 대장의 열(상태 · 결정일 · 담당 · 관련 요구 · 대체한 · 대체된 결정)과 결정마다의 본문 토막(개요 ·
 * 맥락 · 결정 내용 · 검토한 대안 · 결과 · 대체 관계)을 함께 낸다. 상태와 대체 표시는 저장하지 않은 값이라 조회 때 계산한 것을 싣는다.
 */
@Component
class DecisionRows implements FormRows {

  private static final TypeReference<List<Map<String, @Nullable String>>> LINES =
      new TypeReference<>() {};

  private final DocumentMapper mapper;
  private final JsonMapper json = JsonMapper.builder().build();

  DecisionRows(DocumentMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public String name() {
    return "결정";
  }

  @Override
  public List<FormRow> rows(UUID projectId, DocumentForm form) {
    List<FormRow> rows = new ArrayList<>();
    for (DecisionLine line : mapper.decisions(projectId)) {
      Map<String, Object> values = json.readValue(line.fieldValues(), new TypeReference<>() {});
      List<Map<String, @Nullable String>> clauses = json.readValue(line.clauses(), LINES);
      List<Map<String, @Nullable String>> outgoing = json.readValue(line.outgoing(), LINES);
      List<Map<String, @Nullable String>> incoming = json.readValue(line.incoming(), LINES);
      String status =
          line.superseded() == null ? line.status() : line.status() + " · " + line.superseded();
      String date = text(values.get("dec.date"));
      Map<String, @Nullable String> cells = new LinkedHashMap<>();
      cells.put("no", line.no());
      cells.put("title", line.title());
      cells.put("status", status);
      cells.put("date", date);
      cells.put("owner", line.ownerName());
      cells.put("requirements", line.requirements());
      cells.put("replaces", ends(outgoing, "대체"));
      cells.put("replaced_by", ends(incoming, "대체"));
      cells.put("version", String.valueOf(line.version()));
      cells.put(
          "overview",
          "상태 "
              + status
              + "\n결정일 "
              + (date == null ? "미정" : date)
              + "\n담당 "
              + (line.ownerName() == null ? "미정" : line.ownerName()));
      cells.put("context", text(values.get("dec.context")));
      cells.put("clauses", clauses(clauses, incoming));
      cells.put("options", text(values.get("dec.options")));
      cells.put("result", text(values.get("dec.result")));
      cells.put("relations", relations(outgoing, incoming));
      rows.add(
          new FormRow(line.id(), "결정", line.no(), line.version(), line.approved(), null, cells));
    }
    return rows;
  }

  private static @Nullable String text(@Nullable Object value) {
    return value == null ? null : String.valueOf(value);
  }

  /** 그 종류 링크의 상대 결정 — 「번호」 또는 「번호 조항 n」, 쉼표로 */
  private static @Nullable String ends(List<Map<String, @Nullable String>> links, String kind) {
    List<String> names = new ArrayList<>();
    for (Map<String, @Nullable String> link : links) {
      if (kind.equals(link.get("kind"))) {
        names.add(end(link));
      }
    }
    return names.isEmpty() ? null : String.join(", ", names);
  }

  private static String end(Map<String, @Nullable String> link) {
    String clause = link.get("clause");
    String name =
        clause == null ? String.valueOf(link.get("no")) : link.get("no") + " 조항 " + clause;
    return link.get("planned") == null ? name : name + "(예정)";
  }

  /** 조항 — 번호와 본문 한 줄씩, 대체된 조항에는 대체한 결정을 붙인다 */
  private static @Nullable String clauses(
      List<Map<String, @Nullable String>> clauses, List<Map<String, @Nullable String>> incoming) {
    List<String> lines = new ArrayList<>();
    for (Map<String, @Nullable String> clause : clauses) {
      String no = clause.get("no");
      List<String> by = new ArrayList<>();
      List<String> planned = new ArrayList<>();
      for (Map<String, @Nullable String> link : incoming) {
        String target = link.get("clause");
        if ("대체".equals(link.get("kind")) && (target == null || target.equals(no))) {
          (link.get("planned") == null ? by : planned).add(String.valueOf(link.get("no")));
        }
      }
      lines.add(
          no
              + ". "
              + clause.get("text")
              + (by.isEmpty() ? "" : " — " + String.join(", ", by) + "(으)로 대체됨")
              + (planned.isEmpty() ? "" : " — " + String.join(", ", planned) + "(으)로 대체 예정"));
    }
    return lines.isEmpty() ? null : String.join("\n", lines);
  }

  /** 대체 · 보완 관계 — 방향마다 한 줄 */
  private static @Nullable String relations(
      List<Map<String, @Nullable String>> outgoing, List<Map<String, @Nullable String>> incoming) {
    List<String> lines = new ArrayList<>();
    for (Map<String, @Nullable String> link : outgoing) {
      lines.add("이 결정이 " + link.get("kind") + "함: " + end(link));
    }
    for (Map<String, @Nullable String> link : incoming) {
      String clause = link.get("clause");
      lines.add(
          "이 결정을 "
              + link.get("kind")
              + "함: "
              + link.get("no")
              + (clause == null ? "" : "(조항 " + clause + ")")
              + (link.get("planned") == null ? "" : "(예정)"));
    }
    return lines.isEmpty() ? null : String.join("\n", lines);
  }
}
