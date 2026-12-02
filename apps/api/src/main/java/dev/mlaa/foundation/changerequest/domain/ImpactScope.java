package dev.mlaa.foundation.changerequest.domain;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

/**
 * 그 뒤 후보 — 1단계 기록에서 들어오는 열린 링크를 거슬러 깊이 상한까지 걸어, 기록마다 가장 얕은 깊이 하나로 센 깊이별 수.
 *
 * <p>대상 기록과 1단계 기록은 세지 않는다. 지문 · 대조에 넣지 않는다(보이기만).
 *
 * @param records 후보 기록 수(깊이 2 이상)
 * @param byDepth 깊이마다 기록 수(깊이 오름)
 * @param maxDepth 깊이 상한
 * @param cutOff 상한 너머에 더 있음
 */
public record ImpactScope(int records, List<Depth> byDepth, int maxDepth, boolean cutOff) {

  /** 깊이 상한(정책 값 — 실측 뒤 다시 정함) */
  public static final int MAX_DEPTH = 5;

  /**
   * 깊이 하나의 기록 수.
   *
   * @param depth 깊이(2부터)
   * @param records 기록 수
   */
  public record Depth(int depth, int records) {}

  /** 걷기 결과에서 센다 — 뺄 기록(대상)은 깊이와 무관하게 뺀다 */
  public static ImpactScope of(Collection<WalkRow> walked, Set<UUID> exclude, boolean cutOff) {
    Map<Integer, Integer> counts = new TreeMap<>();
    for (WalkRow row : walked) {
      if (row.depth() >= 2 && !exclude.contains(row.id())) {
        counts.merge(row.depth(), 1, Integer::sum);
      }
    }
    List<Depth> byDepth =
        counts.entrySet().stream().map(e -> new Depth(e.getKey(), e.getValue())).toList();
    int total = byDepth.stream().mapToInt(Depth::records).sum();
    return new ImpactScope(total, byDepth, MAX_DEPTH, cutOff);
  }
}
