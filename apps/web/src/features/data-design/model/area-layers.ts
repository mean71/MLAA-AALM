import type { SubjectLink, SubjectSummary } from './data-design';

/** 영역 사이 선 하나 — 위(부모 쪽 영역) → 아래(자식 쪽 영역) */
export interface AreaEdge {
  from: string;
  to: string;
  /** 두 영역 사이 관계 수(두 방향 합) */
  count: number;
  /** 반대 방향 관계 수 — 서로 참조하면 많은 쪽을 방향으로 삼는다 */
  back: number;
  /** 건너뛰는 참조 — 다른 영역을 거쳐서도 이어지는 선(기본은 접음) */
  skip: boolean;
  /** 위로 오르는 선 — 영역끼리 도는 고리라 층 차례를 거스르는 참조 */
  up: boolean;
}

export interface AreaLayers {
  /** 층마다 영역 이름(위 = 1층 = 기반) — 이웃 층과 선이 덜 엇갈리는 차례 */
  layers: string[][];
  layerOf: Map<string, number>;
  edges: AreaEdge[];
}

/**
 * 영역 개요의 층 — 「B 영역의 테이블이 A 영역의 테이블을 부모로 참조한다」면 A가 위, B가 아래.
 * 두 영역이 서로 참조하면 많은 쪽을 방향으로 삼고, 층 = 위에서부터의 가장 긴 길이(돌아오는 고리는 끊음).
 * 위에서부터 읽으면 만들어지는 차례가 된다. 건너뛰는 참조(A → C인데 A → B → C로도 이어짐)는 표시만 한다(접는 것은 화면이 정함).
 * 층 안의 차례는 이웃 층 무게중심으로 여섯 번 위아래로 고른다. 같은 자료면 같은 결과
 */
export function areaLayers(
  subjects: readonly SubjectSummary[],
  links: readonly SubjectLink[],
): AreaLayers {
  const names = subjects.map((s) => s.name).sort((a, b) => a.localeCompare(b, 'ko'));
  const known = new Set(names);
  const count = new Map<string, number>();
  for (const link of links) {
    if (!known.has(link.from) || !known.has(link.to) || link.from === link.to) continue;
    const key = link.from + '\u0000' + link.to;
    count.set(key, (count.get(key) ?? 0) + link.count);
  }
  const edges: AreaEdge[] = [];
  const out = new Map<string, string[]>();
  const inn = new Map<string, string[]>();
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i];
      const b = names[j];
      const ab = count.get(a + '\u0000' + b) ?? 0;
      const ba = count.get(b + '\u0000' + a) ?? 0;
      if (!ab && !ba) continue;
      const [from, to] = ab >= ba ? [a, b] : [b, a];
      edges.push({ from, to, count: ab + ba, back: Math.min(ab, ba), skip: false, up: false });
      out.set(from, [...(out.get(from) ?? []), to]);
      inn.set(to, [...(inn.get(to) ?? []), from]);
    }
  // 고리 끊기 — 차례를 정해(들어오는 것이 없는 영역은 앞, 나가는 것이 없는 영역은 뒤, 나머지는 관계 수로 「나감 − 들어옴」이
  // 큰 영역부터) 차례를 거스르는 선만 층 계산에서 뺀다. 그런 선은 그대로 그린다(위로 오르는 선)
  const rank = new Map<string, number>();
  {
    const left = new Set(names);
    const weightOf = (from: string, to: string) =>
      edges.find((e) => e.from === from && e.to === to)?.count ?? 0;
    const head: string[] = [];
    const tail: string[] = [];
    const live = (list: string[] | undefined) => (list ?? []).filter((n) => left.has(n));
    while (left.size) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const n of [...left])
          if (!live(out.get(n)).length) {
            tail.unshift(n);
            left.delete(n);
            moved = true;
          }
        for (const n of [...left])
          if (!live(inn.get(n)).length) {
            head.push(n);
            left.delete(n);
            moved = true;
          }
      }
      if (!left.size) break;
      let best = '';
      let score = -Infinity;
      for (const n of left) {
        const s =
          live(out.get(n)).reduce((a, q) => a + weightOf(n, q), 0) -
          live(inn.get(n)).reduce((a, q) => a + weightOf(q, n), 0);
        if (s > score) [best, score] = [n, s];
      }
      head.push(best);
      left.delete(best);
    }
    [...head, ...tail].forEach((n, i) => rank.set(n, i));
  }
  const forward = (from: string, to: string) => rank.get(from)! < rank.get(to)!;
  for (const edge of edges) edge.up = !forward(edge.from, edge.to);
  // 층 = 위에서부터의 가장 긴 길이(차례를 따르는 선만)
  const layerOf = new Map<string, number>();
  for (const name of [...names].sort((a, b) => rank.get(a)! - rank.get(b)!)) {
    let level = 0;
    for (const parent of inn.get(name) ?? [])
      if (forward(parent, name)) level = Math.max(level, layerOf.get(parent)! + 1);
    layerOf.set(name, level);
  }
  // 건너뛰는 참조 — 그 선 말고 다른 길로도 닿으면
  for (const edge of edges) {
    const seen = new Set<string>();
    const stack = (out.get(edge.from) ?? []).filter((n) => n !== edge.to);
    while (stack.length) {
      const next = stack.pop()!;
      if (next === edge.to) {
        edge.skip = true;
        break;
      }
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(...(out.get(next) ?? []));
    }
  }
  const depthMax = Math.max(0, ...layerOf.values());
  const crossOf = new Map(subjects.map((s) => [s.name, s.cross]));
  const layers: string[][] = Array.from({ length: depthMax + 1 }, () => []);
  for (const name of names) layers[layerOf.get(name)!].push(name);
  for (const layer of layers) layer.sort((a, b) => (crossOf.get(b) ?? 0) - (crossOf.get(a) ?? 0));
  const position = new Map<string, number>();
  const index = () => layers.forEach((layer) => layer.forEach((n, i) => position.set(n, i)));
  index();
  const sweep = (layer: string[], near: Map<string, string[]>) => {
    const weight = new Map(
      layer.map((n) => {
        const list = near.get(n) ?? [];
        return [
          n,
          list.length
            ? list.reduce((s, q) => s + position.get(q)!, 0) / list.length
            : position.get(n)!,
        ];
      }),
    );
    layer.sort((a, b) => weight.get(a)! - weight.get(b)! || position.get(a)! - position.get(b)!);
    index();
  };
  for (let round = 0; round < 6; round++) {
    for (let c = 1; c < layers.length; c++) sweep(layers[c], inn);
    for (let c = layers.length - 2; c >= 0; c--) sweep(layers[c], out);
  }
  return { layers, layerOf, edges };
}

/** 층 이름 — 1층은 「기반」, 맨 아래 층은 「맨 끝」 */
export function layerLabel(index: number, total: number): string {
  if (index === 0) return `${index + 1}층 · 기반`;
  if (index === total - 1) return `${index + 1}층 · 맨 끝`;
  return `${index + 1}층`;
}
