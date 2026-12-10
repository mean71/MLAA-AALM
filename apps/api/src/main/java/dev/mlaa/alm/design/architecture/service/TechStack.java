package dev.mlaa.alm.design.architecture.service;

import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Counts;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Group;
import dev.mlaa.alm.design.architecture.dto.TechStackDtos.Item;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jspecify.annotations.Nullable;

/**
 * 꼭 적는 항목의 셈 — 값이 있다 = 선택 상태가 정함 · 조건부인 기술 선택. 꼭 적는 항목 = 구분이 필수인 항목 + 따라와서 필수가 된 항목(보이는 것만). 채움이
 * 아니고 해당 없음(까닭 있음)도 아니면 입력 필요. 버전 필요 = 버전을 적는 항목의 값 가운데 버전이 빈 줄 수.
 */
final class TechStack {

  private TechStack() {}

  /** 셈에 드는 기술 선택의 값 */
  record Chosen(
      @Nullable String item,
      String name,
      String state,
      @Nullable String naReason,
      @Nullable String version) {

    boolean valued() {
      return "정함".equals(state) || "조건부".equals(state);
    }
  }

  record Result(Counts counts, List<Group> groups) {}

  /**
   * @param appKinds 프로젝트에 있는 컨테이너 종류
   */
  static Result compute(TechCatalog.Table table, List<Chosen> chosen, Set<String> appKinds) {
    Map<String, List<Chosen>> byItem = new LinkedHashMap<>();
    chosen.stream()
        .filter(c -> c.item() != null)
        .forEach(c -> byItem.computeIfAbsent(c.item(), key -> new ArrayList<>()).add(c));
    Map<String, String> followed = new LinkedHashMap<>();
    Map<String, Boolean> followedVersion = new LinkedHashMap<>();
    Set<String> shown = new java.util.HashSet<>();
    for (TechCatalog.Rule rule : table.rules()) {
      boolean met =
          rule.items().stream()
              .flatMap(id -> byItem.getOrDefault(id, List.of()).stream())
              .anyMatch(
                  c -> c.valued() && (rule.values().isEmpty() || rule.values().contains(c.name())));
      if (!met) {
        continue;
      }
      shown.addAll(rule.shows());
      for (String id : rule.then()) {
        followed.putIfAbsent(id, rule.name());
        if (rule.versionRequired()) {
          followedVersion.put(id, true);
        }
      }
    }
    int required = 0;
    int filled = 0;
    int notApplicable = 0;
    int missing = 0;
    int versionMissing = 0;
    List<Group> groups = new ArrayList<>();
    for (TechCatalog.Group group : table.groups()) {
      boolean groupVisible =
          group.scope().equals("프로젝트")
              || appKinds.contains(group.scope())
              || group.items().stream().anyMatch(item -> byItem.containsKey(item.id()));
      List<Item> items = new ArrayList<>();
      int groupMissing = 0;
      int groupVersion = 0;
      for (TechCatalog.Item item : group.items()) {
        List<Chosen> own = byItem.getOrDefault(item.id(), List.of());
        boolean follows = followed.containsKey(item.id());
        boolean visible =
            groupVisible
                && (!item.onlyWhenFollowed()
                    || follows
                    || shown.contains(item.id())
                    || !own.isEmpty());
        boolean must = visible && (item.level().equals("필수") || follows);
        boolean needsVersion = item.versionRequired() || followedVersion.containsKey(item.id());
        boolean valued = own.stream().anyMatch(Chosen::valued);
        boolean dismissed =
            own.stream()
                .anyMatch(c ->
                    "해당 없음".equals(c.state()) && c.naReason() != null && !c.naReason().isBlank());
        String state = valued ? "채움" : dismissed ? "해당 없음" : must ? "입력 필요" : null;
        if (must) {
          required++;
          if (valued) {
            filled++;
          } else if (dismissed) {
            notApplicable++;
          } else {
            missing++;
            groupMissing++;
          }
        }
        if (visible && needsVersion) {
          int blank =
              (int)
                  own.stream()
                      .filter(c -> c.valued() && (c.version() == null || c.version().isBlank()))
                      .count();
          versionMissing += blank;
          groupVersion += blank;
        }
        items.add(
            new Item(
                item.id(),
                item.name(),
                item.level(),
                item.why(),
                item.values(),
                visible,
                must,
                item.level().equals("필수") && !item.onlyWhenFollowed()
                    ? null
                    : followed.get(item.id()),
                needsVersion,
                state));
      }
      groups.add(
          new Group(group.id(), group.name(), groupVisible, groupMissing, groupVersion, items));
    }
    return new Result(new Counts(required, filled, notApplicable, missing, versionMissing), groups);
  }
}
