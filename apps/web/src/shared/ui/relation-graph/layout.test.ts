import { expect, test } from 'vitest';

import {
  layoutGraph,
  neighborhood,
  nextNode,
  type GraphBand,
  type GraphEdge,
  type GraphNode,
} from './layout';

const bands = [
  { id: 'people', label: '사람' },
  { id: 'system', label: '시스템' },
  { id: 'outside', label: '바깥' },
];

const node = (id: string, band: string): GraphNode => ({ id, label: id, kind: '요소', band });

const nodes = [
  node('a', 'people'),
  node('b', 'people'),
  node('s', 'system'),
  node('x', 'outside'),
  node('y', 'outside'),
];

const edges: GraphEdge[] = [
  { id: '1', from: 'b', to: 's', number: 1 },
  { id: '2', from: 'a', to: 's', number: 2 },
  { id: '3', from: 's', to: 'y', number: 3 },
];

function overlaps(list: ReturnType<typeof layoutGraph>['nodes']) {
  for (const p of list)
    for (const q of list)
      if (p !== q && p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h)
        return true;
  return false;
}

test('줄 방향이면 띠가 위에서 아래로, 같은 띠의 상자는 한 줄에 놓이고 겹치지 않는다', () => {
  const layout = layoutGraph(nodes, edges, bands, { orientation: 'rows' });
  expect(layout.bands.map((b) => b.label)).toEqual(['사람', '시스템', '바깥']);
  const at = new Map(layout.nodes.map((n) => [n.id, n]));
  expect(at.get('a')?.y).toBe(at.get('b')?.y);
  expect(at.get('s')!.y).toBeGreaterThan(at.get('a')!.y);
  expect(at.get('x')!.y).toBeGreaterThan(at.get('s')!.y);
  expect(overlaps(layout.nodes)).toBe(false);
  expect(layout.width).toBeGreaterThan(0);
  expect(layout.height).toBeGreaterThan(at.get('y')!.y);
});

test('칸 방향이면 띠가 왼쪽에서 오른쪽으로 놓인다', () => {
  const layout = layoutGraph(nodes, edges, bands, { orientation: 'columns' });
  const at = new Map(layout.nodes.map((n) => [n.id, n]));
  expect(at.get('a')?.x).toBe(at.get('b')?.x);
  expect(at.get('s')!.x).toBeGreaterThan(at.get('a')!.x);
  expect(overlaps(layout.nodes)).toBe(false);
});

test('뒤 띠의 상자는 앞 띠 이웃의 자리를 따라 고른다 — 이웃이 있는 y가 x보다 앞', () => {
  const layout = layoutGraph(nodes, edges, bands, { orientation: 'rows' });
  const at = new Map(layout.nodes.map((n) => [n.id, n]));
  expect(at.get('y')!.x).toBeLessThan(at.get('x')!.x);
});

test('선은 두 상자의 옆면에서 나가 통로를 지나고 번호 자리를 가진다', () => {
  const layout = layoutGraph(nodes, edges, bands, { orientation: 'rows' });
  expect(layout.edges).toHaveLength(3);
  const line = layout.edges.find((e) => e.id === '3')!;
  const s = layout.nodes.find((n) => n.id === 's')!;
  const y = layout.nodes.find((n) => n.id === 'y')!;
  expect(line.points[0]).toEqual([s.x + s.w / 2, s.y + s.h]);
  expect(line.points[3]).toEqual([y.x + y.w / 2, y.y]);
  expect(line.at[1]).toBeGreaterThan(s.y + s.h);
  expect(line.at[1]).toBeLessThan(y.y);
});

test('띠가 없는 상자도 버리지 않고, 모르는 상자를 가리키는 선은 뺀다', () => {
  const layout = layoutGraph(
    [...nodes, node('z', 'nowhere')],
    [...edges, { id: '9', from: 'z', to: 'ghost', number: 9 }],
    bands,
    { orientation: 'rows' },
  );
  expect(layout.nodes.map((n) => n.id)).toContain('z');
  expect(layout.edges.map((e) => e.id)).not.toContain('9');
});

test('화살표로 그 방향의 가까운 상자로 옮기고, 그 방향에 없으면 그대로', () => {
  const layout = layoutGraph(nodes, edges, bands, { orientation: 'rows' });
  expect(nextNode(layout.nodes, 'a', 'down')).toBe('s');
  expect(nextNode(layout.nodes, 's', 'up')).toMatch(/^[ab]$/);
  const left = layout.nodes.filter((n) => n.band === 'people').sort((p, q) => p.x - q.x)[0];
  expect(nextNode(layout.nodes, left.id, 'left')).toBe(left.id);
  expect(nextNode(layout.nodes, null, 'down')).toBe(layout.nodes[0].id);
});

test('고른 상자의 이웃과 그 선', () => {
  const near = neighborhood(edges, 's');
  expect([...near.nodes].sort()).toEqual(['a', 'b', 'y']);
  expect(near.edges.size).toBe(3);
  expect(neighborhood(edges, null).nodes.size).toBe(0);
});

/** 큰 그림 — 띠 넷에 상자 n개, 선 m개(겹치지 않는 짝, 정해진 씨앗) */
function big(n: number, m: number) {
  const many: GraphNode[] = Array.from({ length: n }, (_, i) => ({
    id: 'n' + i,
    label: '상자 ' + i,
    kind: '표',
    band: 'g' + (i % 4),
  }));
  const lines: GraphEdge[] = [];
  let seed = 7;
  while (lines.length < m) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const from = seed % n;
    const to = Math.floor(seed / n) % n;
    if (from !== to)
      lines.push({
        id: 'e' + lines.length,
        from: 'n' + from,
        to: 'n' + to,
        number: lines.length + 1,
      });
  }
  const groups: GraphBand[] = [0, 1, 2, 3].map((g) => ({ id: 'g' + g, label: '묶음 ' + g }));
  return { many, lines, groups };
}

test('격자 배치 — 띠 한 줄에 wrap개까지 두고 줄을 바꾸며, 상자끼리 겹치지 않는다', () => {
  const { many, lines, groups } = big(64, 300);
  const layout = layoutGraph(many, lines, groups, { orientation: 'rows', wrap: 6 });
  for (const band of layout.bands) {
    const inside = layout.nodes.filter((p) => p.band === band.id);
    const rowsUsed = new Set(inside.map((p) => p.y)).size;
    expect(rowsUsed).toBe(Math.ceil(inside.length / 6));
    for (const p of inside) {
      expect(p.x).toBeGreaterThanOrEqual(band.x);
      expect(p.y + p.h).toBeLessThanOrEqual(band.y + band.h);
    }
  }
  const seen = new Set(layout.nodes.map((p) => `${p.x},${p.y}`));
  expect(seen.size).toBe(64);
  expect(layout.edges).toHaveLength(300);
});

test('그리는 수 — 상자 64 · 선 300과 상자 169 · 선 337의 배치 계산 시간', () => {
  for (const [n, m] of [
    [64, 300],
    [169, 337],
  ] as const) {
    const { many, lines, groups } = big(n, m);
    const started = performance.now();
    const layout = layoutGraph(many, lines, groups, { orientation: 'rows', wrap: 8 });
    const took = performance.now() - started;
    console.info(`배치 계산 상자 ${n} · 선 ${m}: ${took.toFixed(1)}ms`);
    expect(layout.nodes).toHaveLength(n);
    expect(took).toBeLessThan(1000);
  }
});

test('자기 참조 선은 상자 오른쪽으로 도는 고리이고, 둘이면 바깥으로 겹친다', () => {
  const layout = layoutGraph(
    nodes,
    [
      { id: 'l1', from: 's', to: 's', number: 1 },
      { id: 'l2', from: 's', to: 's', number: 2 },
    ],
    bands,
    { orientation: 'rows' },
  );
  const s = layout.nodes.find((n) => n.id === 's')!;
  const [l1, l2] = layout.edges;
  expect(l1.points).toHaveLength(5);
  expect(l1.points[4]).toEqual([s.x + s.w, s.y + s.h / 2]);
  expect(l1.points[2][0]).toBeGreaterThan(s.x + s.w);
  expect(l2.points[2][0]).toBeGreaterThan(l1.points[2][0]);
  expect(layout.width).toBeGreaterThanOrEqual(l2.points[2][0]);
});
