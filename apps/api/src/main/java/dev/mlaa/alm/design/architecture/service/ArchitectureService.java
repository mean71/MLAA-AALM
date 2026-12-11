package dev.mlaa.alm.design.architecture.service;

import dev.mlaa.alm.design.architecture.domain.ArchitectureEdgeRow;
import dev.mlaa.alm.design.architecture.domain.ArchitectureLinkRow;
import dev.mlaa.alm.design.architecture.domain.ArchitectureRecordRow;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Decision;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Driver;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Drivers;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Element;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Linked;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Risk;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Structure;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.StructureElement;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.StructureRelation;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.View;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.App;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Basis;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Placement;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Selection;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Stack;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Used;
import dev.mlaa.alm.design.architecture.mapper.ArchitectureMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 아키텍처 뷰 · 드라이버 — 요소 · 관계 · 품질 속성 시나리오 · 제약 기록의 지금 판과 추적 링크에서 조회 때 계산한다. 저장하지 않고, 쓰기는 기록 엔진의 연산을
 * 그대로 쓴다. 휴지통의 기록은 빠진다.
 */
@Service
public class ArchitectureService {

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final String TECH = "기술";
  private static final List<String> STRUCTURE_KINDS =
      List.of("컨테이너", "공유 코드", "컴포넌트", "계층", "규칙 틀");
  private static final TypeReference<Map<String, Object>> VALUES = new TypeReference<>() {};

  private final ArchitectureMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final JsonMapper json = JsonMapper.builder().build();

  private final TechCatalog catalog;

  ArchitectureService(
      ArchitectureMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      TechCatalog catalog) {
    this.catalog = catalog;
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  /** 뷰 하나(맥락 · 컨테이너 · 배포) */
  @Transactional(readOnly = true)
  public View view(CurrentAccount current, UUID projectId, String view, @Nullable String env) {
    visible(current, projectId);
    if (!ArchitectureViews.known(view)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/view", "모르는 뷰입니다: " + view);
    }
    if (env != null && env.length() > 200) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "환경 값이 너무 깁니다");
    }
    List<Element> elements = new ArrayList<>();
    for (ArchitectureRecordRow row : mapper.records(projectId, "아키텍처 요소")) {
      elements.add(element(row));
    }
    List<ArchitectureViews.Link> links = new ArrayList<>();
    for (ArchitectureRecordRow row : mapper.records(projectId, "아키텍처 관계")) {
      Map<String, Object> values = values(row);
      UUID from = id(values.get("arl.from"));
      UUID to = id(values.get("arl.to"));
      if (from == null || to == null) {
        continue;
      }
      links.add(
          new ArchitectureViews.Link(
              row.id(),
              row.no(),
              from,
              to,
              String.valueOf(values.getOrDefault("arl.kind", "")),
              text(values.get("arl.what")),
              text(values.get("arl.dir")),
              text(values.get("arl.tech")),
              row.version()));
    }
    return ArchitectureViews.view(view, env, elements, links);
  }

  /**
   * 코드 구조 — 컨테이너 · 공유 코드 · 컴포넌트 · 계층 · 규칙 틀과 「허용 의존」 관계를 기록 그대로 낸다(경로 · 물려받음 · 레이어 행렬은 화면이 계산).
   * 컨테이너를 주면 그 컨테이너 아래와 규칙 틀 아래만.
   */
  @Transactional(readOnly = true)
  public Structure structure(CurrentAccount current, UUID projectId, @Nullable UUID container) {
    visible(current, projectId);
    List<StructureElement> all = new ArrayList<>();
    for (ArchitectureRecordRow row : mapper.records(projectId, "아키텍처 요소")) {
      StructureElement element = structureElement(row);
      if (STRUCTURE_KINDS.contains(element.kind())) {
        all.add(element);
      }
    }
    List<StructureElement> elements = container == null ? all : under(all, container);
    Set<UUID> ids = new HashSet<>();
    elements.forEach(element -> ids.add(element.id()));
    List<StructureRelation> relations = new ArrayList<>();
    for (ArchitectureRecordRow row : mapper.records(projectId, "아키텍처 관계")) {
      Map<String, Object> values = values(row);
      UUID from = id(values.get("arl.from"));
      UUID to = id(values.get("arl.to"));
      if (!"허용 의존".equals(values.get("arl.kind"))
          || from == null
          || to == null
          || !ids.contains(from)
          || !ids.contains(to)) {
        continue;
      }
      relations.add(
          new StructureRelation(
              row.id(),
              row.no(),
              from,
              to,
              text(values.get("arl.what")),
              text(values.get("arl.dir")),
              text(values.get("arl.tech")),
              text(values.get("arl.scope")),
              text(values.get("arl.exc_reason")),
              text(values.get("arl.review_on")),
              row.version()));
    }
    return new Structure(elements, relations);
  }

  /** 그 컨테이너와 부모를 따라 그 아래인 것, 규칙 틀과 그 아래 */
  private static List<StructureElement> under(List<StructureElement> all, UUID container) {
    Map<UUID, StructureElement> byId = new LinkedHashMap<>();
    all.forEach(element -> byId.put(element.id(), element));
    List<StructureElement> kept = new ArrayList<>();
    for (StructureElement element : all) {
      StructureElement at = element;
      Set<UUID> seen = new HashSet<>();
      while (at != null && seen.add(at.id())) {
        if (at.id().equals(container) || "규칙 틀".equals(at.kind())) {
          kept.add(element);
          break;
        }
        at = at.parentId() == null ? null : byId.get(at.parentId());
      }
    }
    return kept;
  }

  private StructureElement structureElement(ArchitectureRecordRow row) {
    Map<String, Object> values = values(row);
    return new StructureElement(
        row.id(),
        row.no(),
        title(row),
        row.description(),
        String.valueOf(values.getOrDefault("ael.kind", "")),
        text(values.get("ael.comp_kind")),
        text(values.get("ael.folder")),
        text(values.get("ael.code_root")),
        text(values.get("ael.layout")),
        id(values.get("ael.frame")),
        values.get("ael.frame_ver") instanceof Number number ? number.intValue() : null,
        text(values.get("ael.public")),
        text(values.get("ael.required")),
        text(values.get("ael.exc_kind")),
        text(values.get("ael.exc_rule")),
        text(values.get("ael.exc_reason")),
        text(values.get("ael.review_on")),
        text(values.get("ael.allow_state")),
        id(values.get("ael.parent")),
        row.version(),
        row.approved());
  }

  /** 기술 선택 목록과 꼭 적는 항목의 셈 — 선택마다 쓰이는 요소와 근거 결정, 배포 노드에 올라가는 컨테이너도 함께 낸다 */
  @Transactional(readOnly = true)
  public Stack stack(CurrentAccount current, UUID projectId) {
    visible(current, projectId);
    Map<UUID, ArchitectureRecordRow> elements = new LinkedHashMap<>();
    Map<UUID, Map<String, Object>> of = new LinkedHashMap<>();
    for (ArchitectureRecordRow row : mapper.records(projectId, "아키텍처 요소")) {
      elements.put(row.id(), row);
      of.put(row.id(), values(row));
    }
    Map<UUID, ArchitectureRecordRow> decisions = new LinkedHashMap<>();
    mapper.records(projectId, "결정").forEach(row -> decisions.put(row.id(), row));
    Map<UUID, List<Used>> usedBy = new LinkedHashMap<>();
    Map<UUID, List<Basis>> basis = new LinkedHashMap<>();
    List<Placement> placements = new ArrayList<>();
    for (ArchitectureEdgeRow edge : mapper.edges(projectId)) {
      String from = kindOf(of, edge.fromId());
      String to = kindOf(of, edge.toId());
      if (edge.kind().equals("관련") && TECH.equals(to) && from != null && !TECH.equals(from)) {
        ArchitectureRecordRow user = elements.get(edge.fromId());
        usedBy
            .computeIfAbsent(edge.toId(), key -> new ArrayList<>())
            .add(new Used(edge.id(), user.id(), user.no(), title(user)));
      } else if (edge.kind().equals("관련") && "배포 노드".equals(from) && "컨테이너".equals(to)) {
        placements.add(new Placement(edge.id(), edge.fromId(), edge.toId()));
      } else {
        boolean outward = decisions.containsKey(edge.toId());
        UUID tech = outward ? edge.fromId() : edge.toId();
        ArchitectureRecordRow decision = decisions.get(outward ? edge.toId() : edge.fromId());
        if (decision == null || !TECH.equals(kindOf(of, tech))) {
          continue;
        }
        Map<String, Object> values = values(decision);
        basis
            .computeIfAbsent(tech, key -> new ArrayList<>())
            .add(
                new Basis(
                    edge.id(),
                    outward,
                    decision.id(),
                    decision.no(),
                    title(decision),
                    text(values.get("dec.context")),
                    text(values.get("dec.options")),
                    text(values.get("dec.result"))));
      }
    }
    List<TechStack.Chosen> chosen = new ArrayList<>();
    List<App> apps = new ArrayList<>();
    Set<String> appKinds = new HashSet<>();
    List<ArchitectureRecordRow> selected = new ArrayList<>();
    for (ArchitectureRecordRow row : elements.values()) {
      Map<String, Object> values = of.get(row.id());
      String kind = kindOf(of, row.id());
      if ("컨테이너".equals(kind)) {
        String ckind = text(values.get("ael.ckind"));
        apps.add(new App(row.id(), row.no(), title(row), ckind, row.version()));
        if (ckind != null) {
          appKinds.add(ckind);
        }
      } else if (TECH.equals(kind)) {
        selected.add(row);
        chosen.add(
            new TechStack.Chosen(
                text(values.get("ael.std_item")),
                title(row),
                String.valueOf(values.getOrDefault("ael.sel_state", "미정")),
                text(values.get("ael.na_reason")),
                text(values.get("ael.tech_ver"))));
      }
    }
    TechStack.Result result = TechStack.compute(catalog.table(), chosen, appKinds);
    Set<String> versioned = new HashSet<>();
    result
        .groups()
        .forEach(group ->
            group.items().stream()
                .filter(item -> item.versionRequired())
                .forEach(item -> versioned.add(item.id())));
    List<Selection> selections = new ArrayList<>();
    for (int i = 0; i < selected.size(); i++) {
      ArchitectureRecordRow row = selected.get(i);
      TechStack.Chosen c = chosen.get(i);
      Map<String, Object> values = of.get(row.id());
      boolean versionMissing =
          c.valued()
              && c.item() != null
              && versioned.contains(c.item())
              && (c.version() == null || c.version().isBlank());
      selections.add(
          new Selection(
              row.id(),
              row.no(),
              c.name(),
              row.description(),
              String.valueOf(values.getOrDefault("ael.phase", "목표")),
              c.item(),
              c.state(),
              c.naReason(),
              id(values.get("ael.parent")),
              text(values.get("ael.stage")),
              text(values.get("ael.icon")),
              c.version(),
              text(values.get("ael.pin")),
              text(values.get("ael.eol")),
              text(values.get("ael.license")),
              versionMissing,
              usedBy.getOrDefault(row.id(), List.of()),
              basis.getOrDefault(row.id(), List.of()),
              row.version(),
              row.approved()));
    }
    return new Stack(
        catalog.table().version(), result.counts(), result.groups(), selections, apps, placements);
  }

  private @Nullable String kindOf(Map<UUID, Map<String, Object>> of, UUID id) {
    Map<String, Object> values = of.get(id);
    return values == null ? null : text(values.get("ael.kind"));
  }

  /** 드라이버 — 시나리오 · 제약과 아키텍처 기록에 이어진 결정 · 위험 */
  @Transactional(readOnly = true)
  public Drivers drivers(CurrentAccount current, UUID projectId) {
    visible(current, projectId);
    Map<UUID, Linked> arch = new LinkedHashMap<>();
    for (String kind : List.of("아키텍처 요소", "아키텍처 관계")) {
      for (ArchitectureRecordRow row : mapper.records(projectId, kind)) {
        arch.put(row.id(), new Linked(row.id(), row.no(), title(row)));
      }
    }
    List<ArchitectureRecordRow> scenarios = mapper.records(projectId, "품질 속성 시나리오");
    List<ArchitectureRecordRow> constraints = mapper.records(projectId, "제약");
    for (ArchitectureRecordRow row : scenarios) {
      arch.put(row.id(), new Linked(row.id(), row.no(), title(row)));
    }
    for (ArchitectureRecordRow row : constraints) {
      arch.put(row.id(), new Linked(row.id(), row.no(), title(row)));
    }
    List<ArchitectureLinkRow> links = mapper.links(projectId);
    Map<UUID, ArchitectureLinkRow> others = new LinkedHashMap<>();
    Map<UUID, List<Linked>> targets = new LinkedHashMap<>();
    for (ArchitectureLinkRow link : links) {
      Linked target = arch.get(link.archId());
      if (target == null) {
        continue;
      }
      others.putIfAbsent(link.otherId(), link);
      List<Linked> list = targets.computeIfAbsent(link.otherId(), key -> new ArrayList<>());
      if (!list.contains(target)) {
        list.add(target);
      }
    }
    List<Decision> decisions = new ArrayList<>();
    List<Risk> risks = new ArrayList<>();
    for (ArchitectureLinkRow other : sorted(others.values())) {
      List<Linked> to = sortedLinks(targets.get(other.otherId()));
      String name = other.otherTitle() == null ? other.otherNo() : other.otherTitle();
      if (other.otherKind().equals("결정")) {
        Map<String, Object> values = json.readValue(other.otherFieldValues(), VALUES);
        String stored = text(values.get("dec.status"));
        String state =
            "반려".equals(stored) || "폐기".equals(stored)
                ? stored
                : other.otherApproved() ? "승인" : "제안";
        decisions.add(
            new Decision(
                other.otherId(), other.otherNo(), name, state, text(values.get("dec.date")), to));
      } else if (!other.otherKind().equals("요구")) {
        risks.add(new Risk(other.otherId(), other.otherNo(), name, other.otherKind(), to));
      }
    }
    return new Drivers(drivers(scenarios, links), drivers(constraints, links), decisions, risks);
  }

  private void visible(CurrentAccount current, UUID projectId) {
    scope.organization(current.organizationId());
    if (!mapper.projectExists(projectId) || !permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
  }

  private List<Driver> drivers(List<ArchitectureRecordRow> rows, List<ArchitectureLinkRow> links) {
    List<Driver> drivers = new ArrayList<>();
    for (ArchitectureRecordRow row : rows) {
      List<Linked> decisions = new ArrayList<>();
      List<Linked> requirements = new ArrayList<>();
      for (ArchitectureLinkRow link : links) {
        if (!link.archId().equals(row.id())) {
          continue;
        }
        Linked other =
            new Linked(
                link.otherId(),
                link.otherNo(),
                link.otherTitle() == null ? link.otherNo() : link.otherTitle());
        if (link.otherKind().equals("결정") && !decisions.contains(other)) {
          decisions.add(other);
        } else if (link.otherKind().equals("요구") && !requirements.contains(other)) {
          requirements.add(other);
        }
      }
      drivers.add(
          new Driver(
              row.id(),
              row.no(),
              title(row),
              row.description(),
              row.version(),
              row.approved(),
              values(row),
              sortedLinks(decisions),
              sortedLinks(requirements)));
    }
    return drivers;
  }

  private Element element(ArchitectureRecordRow row) {
    Map<String, Object> values = values(row);
    return new Element(
        row.id(),
        row.no(),
        title(row),
        row.description(),
        String.valueOf(values.getOrDefault("ael.kind", "")),
        String.valueOf(values.getOrDefault("ael.phase", "현행")),
        text(values.get("ael.ckind")),
        text(values.get("ael.tech")),
        text(values.get("ael.resp")),
        text(values.get("ael.spec")),
        text(values.get("ael.env")),
        text(values.get("ael.provider")),
        text(values.get("ael.node_kind")),
        id(values.get("ael.parent")),
        row.version(),
        row.approved());
  }

  private Map<String, Object> values(ArchitectureRecordRow row) {
    return json.readValue(row.fieldValues(), VALUES);
  }

  private static String title(ArchitectureRecordRow row) {
    return row.title() == null ? row.no() : row.title();
  }

  private static @Nullable String text(@Nullable Object value) {
    return value == null ? null : String.valueOf(value);
  }

  private static @Nullable UUID id(@Nullable Object value) {
    return value instanceof String text && !text.isBlank() ? UUID.fromString(text) : null;
  }

  private static final Pattern PART = Pattern.compile("[0-9]+|[^0-9]+");

  /** 번호의 숫자 구간을 수로 견준다(DEC-2 &lt; DEC-10) */
  static final Comparator<String> NUMBER_ORDER =
      (left, right) -> {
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
      };

  private static List<ArchitectureLinkRow> sorted(Iterable<ArchitectureLinkRow> rows) {
    List<ArchitectureLinkRow> list = new ArrayList<>();
    rows.forEach(list::add);
    list.sort(Comparator.comparing(ArchitectureLinkRow::otherNo, NUMBER_ORDER));
    return list;
  }

  private static List<Linked> sortedLinks(@Nullable List<Linked> links) {
    if (links == null) {
      return List.of();
    }
    List<Linked> list = new ArrayList<>(links);
    list.sort(Comparator.comparing(Linked::no, NUMBER_ORDER));
    return list;
  }
}
