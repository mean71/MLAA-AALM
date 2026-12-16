import { describe, expect, test } from 'vitest';

import {
  clusterLayout,
  type ClusterEdge,
  type ClusterInput,
  type ClusterLayout,
  type ClusterNode,
} from './cluster-layout';

/** 무리 셋 — 무리마다 사슬 · 갈래, 무리를 넘는 선, 선 없는 상자, 자기 참조 */
function sample(): ClusterInput {
  const nodes: ClusterNode[] = [];
  const edges: ClusterEdge[] = [];
  const groups = ['G-01', 'G-02', 'G-03'];
  groups.forEach((g, gi) => {
    for (let k = 1; k <= 8; k++)
      nodes.push({
        id: `${g}-${k}`,
        key: `${g}-${k}`,
        label: `상자 ${gi}-${k}`,
        group: g,
        h: 40 + 18 * (k % 3),
      });
    for (let k = 2; k <= 6; k++)
      edges.push({ id: `${g}-e${k}`, from: `${g}-${Math.max(1, k - 2)}`, to: `${g}-${k}` });
    edges.push({ id: `${g}-self`, from: `${g}-3`, to: `${g}-3` });
  });
  edges.push({ id: 'x1', from: 'G-01-2', to: 'G-02-4' });
  edges.push({ id: 'x2', from: 'G-02-5', to: 'G-03-1' });
  edges.push({ id: 'x3', from: 'G-03-6', to: 'G-01-5' });
  return { nodes, edges, groups: groups.map((id) => ({ id, label: id })) };
}

/** 허브 하나(자식 12) — 무리 둘에 걸침 */
function withHub(): ClusterInput {
  const nodes: ClusterNode[] = [{ id: 'hub', key: 'A-00', label: '허브', group: 'A' }];
  const edges: ClusterEdge[] = [];
  for (let k = 1; k <= 12; k++) {
    const id = `c${k}`;
    nodes.push({
      id,
      key: `A-${String(k).padStart(2, '0')}`,
      label: `자식 ${k}`,
      group: k <= 6 ? 'A' : 'B',
    });
    edges.push({ id: `h${k}`, from: 'hub', to: id });
  }
  edges.push({ id: 'n1', from: 'c1', to: 'c2' });
  edges.push({ id: 'n2', from: 'c7', to: 'c8' });
  return {
    nodes,
    edges,
    groups: [
      { id: 'A', label: 'A' },
      { id: 'B', label: 'B' },
    ],
  };
}

function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 시간을 뺀 결과 — 같은 배치인지 견줄 때 */
function shape(layout: ClusterLayout) {
  const { timings: _timings, ...rest } = layout;
  void _timings;
  return rest;
}

/** 끝 상자가 아닌 상자의 안(1px 안쪽)을 지나는 선 수 */
function throughCount(layout: ClusterLayout): number {
  const inside = (
    a: [number, number],
    b: [number, number],
    r: { x: number; y: number; w: number; h: number },
  ) => {
    const x0 = r.x + 1;
    const x1 = r.x + r.w - 1;
    const y0 = r.y + 1;
    const y1 = r.y + r.h - 1;
    let t0 = 0;
    let t1 = 1;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    for (const [p, q] of [
      [-dx, a[0] - x0],
      [dx, x1 - a[0]],
      [-dy, a[1] - y0],
      [dy, y1 - a[1]],
    ]) {
      if (p === 0) {
        if (q < 0) return false;
        continue;
      }
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
    return t1 - t0 > 1e-6;
  };
  let n = 0;
  for (const e of layout.edges)
    for (const box of layout.nodes) {
      if (box.id === e.from || box.id === e.to) continue;
      if (e.points.some((p, i) => i > 0 && inside(e.points[i - 1], p, box))) n++;
    }
  return n;
}

function overlapCount(layout: ClusterLayout): number {
  let n = 0;
  const list = layout.nodes;
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) n++;
    }
  return n;
}

describe('clusterLayout', () => {
  test('받은 차례를 섞어도 같은 배치', () => {
    const input = sample();
    const base = shape(clusterLayout(input));
    for (const seed of [1, 7, 42]) {
      const again = clusterLayout({
        ...input,
        nodes: shuffled(input.nodes, seed),
        edges: shuffled(input.edges, seed + 1),
        groups: shuffled(input.groups ?? [], seed + 2),
      });
      expect(shape(again)).toEqual(base);
    }
  });

  test('상자 겹침 0 · 상자를 뚫는 선 0 · 배선 못 한 선 0', () => {
    for (const input of [sample(), withHub()]) {
      const layout = clusterLayout(input);
      expect(overlapCount(layout)).toBe(0);
      expect(throughCount(layout)).toBe(0);
      expect(layout.unrouted).toEqual([]);
    }
  });

  test('선은 하나도 사라지지 않는다 — 그린 선 · 꼬리표 · 배선 못 한 선을 합치면 받은 선 전부', () => {
    const input = sample();
    const layout = clusterLayout(input);
    const accounted = [
      ...layout.edges.map((e) => e.id),
      ...layout.tagged,
      ...layout.unrouted,
    ].sort();
    expect(accounted).toEqual(input.edges.map((e) => e.id).sort());
  });

  test('상자 하나를 더해도 다른 무리의 상자는 제자리', () => {
    const input = sample();
    const before = clusterLayout(input);
    const after = clusterLayout({
      ...input,
      nodes: [...input.nodes, { id: 'G-03-9', key: 'G-03-9', label: '새 상자', group: 'G-03' }],
    });
    const frameOf = (l: ClusterLayout, g: string) => l.frames.find((f) => f.id === g)!;
    const local = (l: ClusterLayout, id: string) => {
      const n = l.nodes.find((b) => b.id === id)!;
      const f = frameOf(l, n.group);
      return [n.x - f.x, n.y - f.y];
    };
    for (const n of before.nodes.filter((b) => b.group !== 'G-03'))
      expect(local(after, n.id)).toEqual(local(before, n.id));
  });

  test('무리마다 틀 하나, 상자는 제 무리 틀 안', () => {
    const layout = clusterLayout(sample());
    expect(layout.frames.map((f) => f.id).sort()).toEqual(['G-01', 'G-02', 'G-03']);
    for (const n of layout.nodes) {
      const f = layout.frames.find((g) => g.id === n.group)!;
      expect(n.x).toBeGreaterThanOrEqual(f.x);
      expect(n.y).toBeGreaterThanOrEqual(f.y);
      expect(n.x + n.w).toBeLessThanOrEqual(f.x + f.w);
      expect(n.y + n.h).toBeLessThanOrEqual(f.y + f.h);
    }
  });

  test('부모는 자식보다 왼쪽', () => {
    const layout = clusterLayout(sample());
    const at = new Map(layout.nodes.map((n) => [n.id, n]));
    for (const e of sample().edges.filter((e) => e.from !== e.to && e.id.startsWith('G-'))) {
      expect(at.get(e.from)!.x).toBeLessThan(at.get(e.to)!.x);
    }
  });

  test('허브 — 선은 그리지 않고 반대 끝 상자에 꼬리표', () => {
    const layout = clusterLayout(withHub());
    expect(layout.hubs).toEqual(['hub']);
    expect(layout.edges.some((e) => e.from === 'hub' || e.to === 'hub')).toBe(false);
    expect(layout.tagged).toHaveLength(12);
    expect(layout.tags.c1).toEqual(['↑ 허브']);
    expect(layout.edges.map((e) => e.id).sort()).toEqual(['n1', 'n2']);
  });

  test('허브 — 문턱 아래면 허브가 아니다', () => {
    const layout = clusterLayout({ ...withHub(), policy: { hub: 13 } });
    expect(layout.hubs).toEqual([]);
    expect(layout.tagged).toEqual([]);
    expect(layout.edges).toHaveLength(14);
  });

  test('허브 — 중심 보기의 중심이면 선을 그린다', () => {
    const layout = clusterLayout({ ...withHub(), focus: 'hub' });
    expect(layout.hubs).toEqual([]);
    expect(layout.edges.filter((e) => e.from === 'hub')).toHaveLength(12);
  });

  test('중심 보기 — 중심과 바로 이어진 상자만', () => {
    const layout = clusterLayout({ ...sample(), focus: 'G-01-2' });
    expect(layout.nodes.map((n) => n.id).sort()).toEqual(['G-01-1', 'G-01-2', 'G-01-4', 'G-02-4']);
  });

  test('연 범위 — 이웃 무리에는 이어진 상자만 놓인다', () => {
    const input = sample();
    const layout = clusterLayout({
      ...input,
      groups: (input.groups ?? []).map((g) => ({ ...g, open: g.id === 'G-01' })),
    });
    const outside = layout.nodes
      .filter((n) => n.group !== 'G-01')
      .map((n) => n.id)
      .sort();
    expect(outside).toEqual(['G-02-4', 'G-03-6']);
    expect(layout.frames.find((f) => f.id === 'G-02')!.open).toBe(false);
    expect(throughCount(layout)).toBe(0);
  });

  test('상한 — 넘으면 이웃 무리를 상자 하나로 접고, 접어도 넘으면 넘음으로 알린다', () => {
    const input = sample();
    const edges = [
      ...input.edges,
      { id: 'x4', from: 'G-01-7', to: 'G-02-1' },
      { id: 'x5', from: 'G-01-8', to: 'G-02-2' },
    ];
    const groups = (input.groups ?? []).map((g) => ({ ...g, open: g.id === 'G-02' }));
    const open = clusterLayout({ ...input, edges, groups });
    expect(open.nodes).toHaveLength(12);
    const capped = clusterLayout({ ...input, edges, groups, policy: { cap: 9 } });
    const folded = capped.nodes.filter((n) => n.members);
    expect(folded.map((n) => [n.id, n.members])).toEqual([
      ['fold:G-01', ['G-01-2', 'G-01-7', 'G-01-8']],
    ]);
    expect(capped.nodes).toHaveLength(10);
    expect(capped.over).toBe(true);
    expect(
      capped.edges
        .filter((e) => e.from === 'fold:G-01')
        .map((e) => e.to)
        .sort(),
    ).toEqual(['G-02-1', 'G-02-2', 'G-02-4']);
    const fits = clusterLayout({ ...input, edges, groups, policy: { cap: 10 } });
    expect(fits.over).toBe(false);
  });

  test('크기 — 상자와 선이 모두 그림 안', () => {
    const layout = clusterLayout(sample());
    for (const n of layout.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.x + n.w).toBeLessThanOrEqual(layout.width);
      expect(n.y + n.h).toBeLessThanOrEqual(layout.height);
    }
    for (const p of layout.edges.flatMap((e) => e.points)) {
      expect(p[0]).toBeGreaterThanOrEqual(0);
      expect(p[1]).toBeGreaterThanOrEqual(0);
      expect(p[0]).toBeLessThanOrEqual(layout.width);
      expect(p[1]).toBeLessThanOrEqual(layout.height);
    }
  });

  test('큰 그림 — 무리 열 · 상자 120에서도 겹침 · 뚫음 · 배선 못 함 0, 비율 0.6 ~ 1.8', () => {
    const nodes: ClusterNode[] = [];
    const edges: ClusterEdge[] = [];
    for (let g = 0; g < 10; g++)
      for (let k = 0; k < 12; k++) {
        const id = `n${g}-${k}`;
        nodes.push({ id, key: id, label: id, group: `g${g}`, h: 40 + 18 * (k % 4) });
        if (k) edges.push({ id: `e${g}-${k}`, from: `n${g}-${Math.floor((k - 1) / 2)}`, to: id });
        if (k === 5) edges.push({ id: `x${g}`, from: id, to: `n${(g + 3) % 10}-${(g * 7) % 12}` });
      }
    const layout = clusterLayout({ nodes, edges });
    expect(overlapCount(layout)).toBe(0);
    expect(throughCount(layout)).toBe(0);
    expect(layout.unrouted).toEqual([]);
    const ratio = layout.width / layout.height;
    expect(ratio).toBeGreaterThanOrEqual(0.6);
    expect(ratio).toBeLessThanOrEqual(1.8);
  });
});
