package dev.mlaa.alm.design.architecture.service;

import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Element;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.Relation;
import dev.mlaa.alm.design.architecture.dto.ArchitectureDtos.View;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 뷰 계산 — 같은 요소 · 관계를 뷰마다 범위만 달리 고른다(저장하지 않음, 상태 없음).
 *
 * <p>맥락은 사람 · 대상 시스템 · 바깥 시스템, 컨테이너는 그 위에 컨테이너, 배포는 배포 노드(환경을 고르면 그 환경의 노드와 조상)와 그 노드와 통신하는 사람 · 바깥
 * 시스템. 관계는 종류 「통신」만 — 끝 요소가 그 뷰에 없으면 부모를 따라 보이는 조상으로 올리고, 부모가 없는 컨테이너 · 배포 노드 · 공유 코드 · 컴포넌트는 대상
 * 시스템이 하나뿐일 때 그 시스템으로 올린다. 올린 두 끝이 같으면 빼고, 같은 짝은 한 줄로 묶는다.
 */
public final class ArchitectureViews {

  /** 뷰 이름 → 늘 보이는 요소 종류 */
  static final Map<String, Set<String>> KINDS =
      Map.of(
          "context", Set.of("사람", "대상 시스템", "바깥 시스템"),
          "container", Set.of("사람", "대상 시스템", "바깥 시스템", "컨테이너"),
          "deployment", Set.of("배포 노드"));

  /** 부모가 없을 때 대상 시스템 안으로 치는 종류 */
  private static final Set<String> INSIDE = Set.of("컨테이너", "배포 노드", "공유 코드", "컴포넌트");

  /** 배포 뷰에서 이어진 것만 함께 보이는 종류 */
  private static final Set<String> ENDPOINTS = Set.of("사람", "바깥 시스템");

  private ArchitectureViews() {}

  public static boolean known(String view) {
    return KINDS.containsKey(view);
  }

  /**
   * 관계 원천 한 줄.
   *
   * @param kind 관계 종류(통신 · 허용 의존 · 코드 사용)
   */
  public record Link(
      UUID id,
      String no,
      UUID from,
      UUID to,
      String kind,
      @Nullable String what,
      @Nullable String dir,
      @Nullable String tech,
      int version) {}

  /** 요소(번호 순) · 관계(번호 순)에서 뷰 하나를 계산한다 */
  public static View view(String view, @Nullable String env, List<Element> all, List<Link> links) {
    Map<UUID, Element> byId = new LinkedHashMap<>();
    all.forEach(element -> byId.put(element.id(), element));
    Set<String> environments = new TreeSet<>();
    for (Element element : all) {
      if (element.kind().equals("배포 노드") && element.env() != null && !element.env().isBlank()) {
        environments.add(element.env());
      }
    }
    String chosen = view.equals("deployment") && env != null && !env.isBlank() ? env : null;
    Set<UUID> shown = new LinkedHashSet<>();
    for (Element element : all) {
      if (KINDS.get(view).contains(element.kind())
          || (view.equals("deployment") && ENDPOINTS.contains(element.kind()))) {
        shown.add(element.id());
      }
    }
    if (chosen != null) {
      Set<UUID> keep = new HashSet<>();
      for (Element element : all) {
        if (element.kind().equals("배포 노드") && chosen.equals(element.env())) {
          for (UUID at = element.id(); at != null && keep.add(at); ) {
            Element up = byId.get(at);
            at = up == null ? null : up.parentId();
          }
        }
      }
      shown.removeIf(id -> byId.get(id).kind().equals("배포 노드") && !keep.contains(id));
    }
    List<Element> systems =
        all.stream().filter(element -> element.kind().equals("대상 시스템")).toList();
    UUID system =
        systems.size() == 1 && shown.contains(systems.get(0).id()) ? systems.get(0).id() : null;
    Map<String, List<Link>> pairs = new LinkedHashMap<>();
    for (Link link : links) {
      if (!link.kind().equals("통신")) {
        continue;
      }
      UUID from = lift(link.from(), shown, byId, system);
      UUID to = lift(link.to(), shown, byId, system);
      if (from == null || to == null || from.equals(to)) {
        continue;
      }
      pairs.computeIfAbsent(from + ">" + to, key -> new ArrayList<>()).add(link);
    }
    List<Relation> relations = new ArrayList<>();
    Set<UUID> joined = new HashSet<>();
    for (List<Link> group : pairs.values()) {
      Link first = group.get(0);
      UUID from = lift(first.from(), shown, byId, system);
      UUID to = lift(first.to(), shown, byId, system);
      joined.add(from);
      joined.add(to);
      relations.add(
          new Relation(
              first.id(),
              first.no(),
              from,
              to,
              distinct(group.stream().map(Link::what).toList()),
              distinct(group.stream().map(Link::dir).toList()),
              distinct(group.stream().map(Link::tech).toList()),
              first.version(),
              group.size()));
    }
    List<Element> elements = new ArrayList<>();
    for (Element element : all) {
      if (!shown.contains(element.id())) {
        continue;
      }
      // 배포 뷰의 사람 · 바깥 시스템은 그림 안 노드와 통신할 때만
      if (view.equals("deployment")
          && ENDPOINTS.contains(element.kind())
          && !joined.contains(element.id())) {
        continue;
      }
      elements.add(element);
    }
    return new View(view, chosen, List.copyOf(environments), elements, relations);
  }

  private static @Nullable UUID lift(
      UUID id, Set<UUID> shown, Map<UUID, Element> byId, @Nullable UUID system) {
    Element start = byId.get(id);
    if (start == null) {
      return null;
    }
    Set<UUID> seen = new HashSet<>();
    for (Element at = start; at != null && seen.add(at.id()); at = up(at, byId)) {
      if (shown.contains(at.id())) {
        return at.id();
      }
      if (at.parentId() == null && INSIDE.contains(at.kind())) {
        return system;
      }
    }
    return null;
  }

  private static @Nullable Element up(Element element, Map<UUID, Element> byId) {
    return element.parentId() == null ? null : byId.get(element.parentId());
  }

  /** 겹치지 않는 값을 가운뎃점으로 — 없으면 null */
  private static @Nullable String distinct(List<@Nullable String> values) {
    Set<String> kept = new LinkedHashSet<>();
    for (String value : values) {
      if (value != null && !value.isBlank()) {
        kept.add(value.strip());
      }
    }
    return kept.isEmpty() ? null : String.join(" · ", kept);
  }
}
