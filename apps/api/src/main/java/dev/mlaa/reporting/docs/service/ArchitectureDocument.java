package dev.mlaa.reporting.docs.service;

import dev.mlaa.reporting.docs.domain.LinkedRecord;
import dev.mlaa.reporting.docs.domain.RecordText;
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
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 아키텍처 정의서(전체 양식) — 절 열둘을 늘 같은 차례로 싣고, 절마다 정해진 원천 기록에서 그린다.
 *
 * <p>글 절(1 소개와 목표 · 4 해법 전략 · 6 런타임 뷰 · 8 횡단 개념 · 12 용어)은 그 번호의 정의서 절 글 기록의 설명, 표 절은 제약(2) · 맥락
 * 요소(3) · 컨테이너(5) · 배포 노드(7) · 이어진 결정(9) · 품질 속성 시나리오(10) · 이어진 위험 · 기술 부채(11). 절 글 기록에 해당 없음 이유가
 * 있으면 그 절의 「해당 없음(검토함)」 이유로 싣는다. 원천이 없는 절도 빼지 않는다(채울 곳이 보이게). 그림 절의 그림은 화면이 같은 기록으로 그리고 종이에는 그 요소
 * 표를 싣는다.
 */
@Component
class ArchitectureDocument {

  static final String FORM = "아키텍처 정의서";

  private static final String NOT_SET = "미정";
  private static final String ELEMENT = "아키텍처 요소";
  private static final String SECTION = "정의서 절 글";
  private static final TypeReference<Map<String, Object>> VALUES = new TypeReference<>() {};

  /** 절 번호 → 이름(요구의 차례) */
  static final List<String> TITLES =
      List.of(
          "소개와 목표",
          "제약",
          "맥락과 범위",
          "해법 전략",
          "빌딩 블록 뷰",
          "런타임 뷰",
          "배포 뷰",
          "횡단 개념",
          "아키텍처 결정",
          "품질 요구",
          "위험과 기술 부채",
          "용어");

  private static final Set<Integer> TEXT_SECTIONS = Set.of(1, 4, 6, 8, 12);

  private final DocumentMapper mapper;
  private final Clock clock;
  private final JsonMapper json = JsonMapper.builder().build();

  ArchitectureDocument(DocumentMapper mapper, Clock clock) {
    this.mapper = mapper;
    this.clock = clock;
  }

  /** 한 줄 — 열쇠 → 값과 그 값의 원천 기록 */
  private record Line(Map<String, @Nullable String> cells, RecordText source) {}

  DocumentView view(UUID projectId, String projectName) {
    List<RecordText> all =
        mapper.recordTexts(projectId, List.of(ELEMENT, "품질 속성 시나리오", "제약", SECTION));
    Map<String, List<RecordText>> byKind = new HashMap<>();
    Map<UUID, RecordText> byId = new HashMap<>();
    Map<RecordText, Map<String, Object>> values = new HashMap<>();
    for (RecordText record : all) {
      byKind.computeIfAbsent(record.kind(), key -> new ArrayList<>()).add(record);
      byId.put(record.id(), record);
      values.put(record, json.readValue(record.fieldValues(), VALUES));
    }
    Function<RecordText, Map<String, Object>> of = values::get;
    Map<Integer, RecordText> texts = new HashMap<>();
    for (RecordText text : byKind.getOrDefault(SECTION, List.of())) {
      if (of.apply(text).get("asc.no") instanceof Number number) {
        texts.putIfAbsent(number.intValue(), text);
      }
    }
    List<RecordText> elements = byKind.getOrDefault(ELEMENT, List.of());
    List<Section> sections = new ArrayList<>();
    boolean[] draft = {false};
    for (int no = 1; no <= 12; no++) {
      String title = no + " " + TITLES.get(no - 1);
      RecordText text = texts.get(no);
      if (TEXT_SECTIONS.contains(no)) {
        if (text != null && !text.approved()) {
          draft[0] = true;
        }
        sections.add(
            new Section(
                "s" + no,
                title,
                1,
                "글",
                text == null || text.description() == null ? null : text.description(),
                null,
                null,
                null,
                text == null ? null : naReason(of.apply(text)),
                text == null || text.description() == null
                    ? null
                    : List.of(source(text, new FieldPath("description", null)))));
        continue;
      }
      List<Column> columns = new ArrayList<>();
      List<Line> lines = new ArrayList<>();
      switch (no) {
        case 2 -> {
          columns(columns, "no:번호", "kind:종류", "title:설명", "source:출처", "driver:드라이버");
          for (RecordText record : byKind.getOrDefault("제약", List.of())) {
            Map<String, Object> v = of.apply(record);
            lines.add(
                line(
                    record,
                    "kind",
                    str(v.get("cns.kind")),
                    "source",
                    str(v.get("cns.source")),
                    "driver",
                    yes(v.get("cns.driver"))));
          }
        }
        case 3 -> {
          columns(columns, "no:번호", "title:이름", "kind:종류", "description:설명");
          for (RecordText record : elements) {
            String kind = str(of.apply(record).get("ael.kind"));
            if (Set.of("사람", "대상 시스템", "바깥 시스템").contains(kind)) {
              lines.add(line(record, "kind", kind));
            }
          }
        }
        case 5 -> {
          columns(columns, "no:번호", "title:이름", "ckind:종류", "tech:기술", "resp:책임", "modules:모듈 수");
          Map<UUID, Integer> modules = modules(elements, of);
          for (RecordText record : elements) {
            Map<String, Object> v = of.apply(record);
            String kind = str(v.get("ael.kind"));
            if (Set.of("컨테이너", "공유 코드").contains(kind)) {
              lines.add(
                  line(
                      record,
                      "ckind",
                      kind.equals("공유 코드") ? kind : str(v.get("ael.ckind")),
                      "tech",
                      str(v.get("ael.tech")),
                      "resp",
                      str(v.get("ael.resp")),
                      "modules",
                      String.valueOf(modules.getOrDefault(record.id(), 0))));
            }
          }
        }
        case 7 -> {
          columns(
              columns, "no:번호", "title:이름", "env:환경", "node_kind:노드 종류", "provider:제공자", "spec:사양");
          for (RecordText record : elements) {
            Map<String, Object> v = of.apply(record);
            if ("배포 노드".equals(str(v.get("ael.kind")))) {
              lines.add(
                  line(
                      record,
                      "env",
                      str(v.get("ael.env")),
                      "node_kind",
                      str(v.get("ael.node_kind")),
                      "provider",
                      str(v.get("ael.provider")),
                      "spec",
                      str(v.get("ael.spec"))));
            }
          }
        }
        case 9, 11 -> {
          boolean decisions = no == 9;
          if (decisions) {
            columns(columns, "no:번호", "title:제목", "state:상태", "date:결정일", "targets:닿는 요소");
          } else {
            columns(columns, "no:번호", "title:설명", "kind:종류", "targets:닿는 요소");
          }
          lines.addAll(linked(projectId, byId, decisions));
        }
        default -> {
          columns(
              columns,
              "no:번호",
              "attr:품질 속성",
              "stimulus:자극",
              "response:응답",
              "measure:응답 측정",
              "importance:중요도",
              "difficulty:난이도");
          for (RecordText record : byKind.getOrDefault("품질 속성 시나리오", List.of())) {
            Map<String, Object> v = of.apply(record);
            String target = str(v.get("qas.target"));
            String unit = str(v.get("qas.unit"));
            lines.add(
                line(
                    record,
                    "attr",
                    str(v.get("qas.attr")),
                    "stimulus",
                    str(v.get("qas.stimulus")),
                    "response",
                    str(v.get("qas.response")),
                    "measure",
                    target == null ? null : unit == null ? target : target + " " + unit,
                    "importance",
                    str(v.get("qas.importance")),
                    "difficulty",
                    str(v.get("qas.difficulty"))));
          }
        }
      }
      List<Row> rows = new ArrayList<>();
      for (Line line : lines) {
        if (!line.source().approved()) {
          draft[0] = true;
        }
        rows.add(row(columns, line));
      }
      sections.add(
          new Section(
              "s" + no,
              title,
              1,
              "표",
              null,
              columns,
              rows,
              null,
              text == null ? null : naReason(of.apply(text)),
              null));
    }
    int filled = 0;
    int skipped = 0;
    for (Section section : sections) {
      boolean has =
          section.kind().equals("글")
              ? section.text() != null && !section.text().isBlank()
              : section.rows() != null && !section.rows().isEmpty();
      if (has) {
        filled++;
      } else if (section.notApplicableReason() != null) {
        skipped++;
      }
    }
    Map<String, Integer> summary = new LinkedHashMap<>();
    summary.put("채운 절", filled);
    summary.put("해당 없음 절", skipped);
    summary.put("미정 절", sections.size() - filled - skipped);
    return new DocumentView(
        FORM,
        FORM,
        projectName,
        OffsetDateTime.now(clock),
        draft[0],
        Map.of(),
        summary,
        sections,
        List.of());
  }

  /** 결정(9) 또는 위험 · 기술 부채(11) — 아키텍처 기록과 이어진 것만, 닿는 요소를 함께 */
  private List<Line> linked(UUID projectId, Map<UUID, RecordText> arch, boolean decisions) {
    Map<UUID, LinkedRecord> others = new LinkedHashMap<>();
    Map<UUID, List<String>> targets = new HashMap<>();
    Map<UUID, Set<UUID>> seen = new HashMap<>();
    for (LinkedRecord link : mapper.architectureLinks(projectId)) {
      if (decisions != link.kind().equals("결정")) {
        continue;
      }
      others.putIfAbsent(link.id(), link);
      RecordText target = arch.get(link.archId());
      if (target != null
          && seen.computeIfAbsent(link.id(), key -> new HashSet<>()).add(target.id())) {
        targets.computeIfAbsent(link.id(), key -> new ArrayList<>()).add(name(target));
      }
    }
    List<LinkedRecord> sorted = new ArrayList<>(others.values());
    sorted.sort(Comparator.comparing(LinkedRecord::no, ArchitectureDocument::numberOrder));
    List<Line> lines = new ArrayList<>();
    for (LinkedRecord other : sorted) {
      Map<String, Object> v = json.readValue(other.fieldValues(), VALUES);
      RecordText source =
          new RecordText(
              other.id(),
              other.kind(),
              other.no(),
              other.version(),
              other.approved(),
              other.title(),
              null,
              other.fieldValues());
      String joined = String.join(", ", targets.getOrDefault(other.id(), List.of()));
      if (decisions) {
        String stored = str(v.get("dec.status"));
        String state =
            "반려".equals(stored) || "폐기".equals(stored) ? stored : other.approved() ? "승인" : "제안";
        lines.add(line(source, "state", state, "date", str(v.get("dec.date")), "targets", joined));
      } else {
        lines.add(line(source, "kind", other.kind(), "targets", joined));
      }
    }
    return lines;
  }

  /** 컨테이너 · 공유 코드마다 그 아래(부모를 따라) 모듈 수 */
  private static Map<UUID, Integer> modules(
      List<RecordText> elements, Function<RecordText, Map<String, Object>> of) {
    Map<UUID, UUID> parent = new HashMap<>();
    for (RecordText record : elements) {
      if (of.apply(record).get("ael.parent") instanceof String id && !id.isBlank()) {
        parent.put(record.id(), UUID.fromString(id));
      }
    }
    Map<UUID, Integer> counts = new HashMap<>();
    for (RecordText record : elements) {
      Map<String, Object> v = of.apply(record);
      if (!"컴포넌트".equals(str(v.get("ael.kind"))) || !"모듈".equals(str(v.get("ael.comp_kind")))) {
        continue;
      }
      Set<UUID> seen = new HashSet<>();
      for (UUID at = parent.get(record.id()); at != null && seen.add(at); at = parent.get(at)) {
        counts.merge(at, 1, Integer::sum);
      }
    }
    return counts;
  }

  private static void columns(List<Column> columns, String... pairs) {
    for (String pair : pairs) {
      int at = pair.indexOf(':');
      columns.add(new Column(pair.substring(0, at), pair.substring(at + 1)));
    }
  }

  /** 기록 한 줄 — no · title · description은 기록에서, 나머지는 열쇠 · 값 짝 */
  private static Line line(RecordText record, @Nullable String... pairs) {
    Map<String, @Nullable String> cells = new LinkedHashMap<>();
    cells.put("no", record.no());
    cells.put("title", record.title());
    cells.put("description", record.description());
    for (int i = 0; i + 1 < pairs.length; i += 2) {
      cells.put(pairs[i], pairs[i + 1]);
    }
    return new Line(cells, record);
  }

  private static Row row(List<Column> columns, Line line) {
    Map<String, String> cells = new LinkedHashMap<>();
    Map<String, List<Source>> sources = new LinkedHashMap<>();
    Map<String, String> empty = new LinkedHashMap<>();
    for (Column column : columns) {
      String value = line.cells().get(column.key());
      if (value == null || value.isBlank()) {
        cells.put(column.key(), "");
        empty.put(column.key(), NOT_SET);
        continue;
      }
      cells.put(column.key(), value);
      sources.put(column.key(), List.of(source(line.source(), null)));
    }
    return new Row(cells, sources, empty);
  }

  private static Source source(RecordText record, @Nullable FieldPath path) {
    return new Source(
        record.id(), record.kind(), record.no(), record.version(), record.approved(), path);
  }

  private static @Nullable String naReason(Map<String, Object> values) {
    String reason = str(values.get("asc.na_reason"));
    return reason == null || reason.isBlank() ? null : "해당 없음(검토함) — " + reason;
  }

  private static String name(RecordText record) {
    return record.title() == null ? record.no() : record.no() + " " + record.title();
  }

  private static @Nullable String str(@Nullable Object value) {
    return value == null ? null : String.valueOf(value);
  }

  private static @Nullable String yes(@Nullable Object value) {
    return value instanceof Boolean flag ? (flag ? "예" : "아니오") : null;
  }

  private static final Pattern PART = Pattern.compile("[0-9]+|[^0-9]+");

  /** 번호의 숫자 구간을 수로 견준다 */
  static int numberOrder(String left, String right) {
    Matcher a = PART.matcher(left);
    Matcher b = PART.matcher(right);
    while (a.find() && b.find()) {
      String x = a.group();
      String y = b.group();
      int order =
          Character.isDigit(x.charAt(0)) && Character.isDigit(y.charAt(0))
              ? Long.compare(Long.parseLong(x), Long.parseLong(y))
              : x.compareTo(y);
      if (order != 0) {
        return order;
      }
    }
    return Integer.compare(left.length(), right.length());
  }
}
