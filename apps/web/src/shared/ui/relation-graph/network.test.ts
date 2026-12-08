import { expect, test } from 'vitest';

import {
  layoutGraph,
  type GraphBand,
  type GraphEdge,
  type GraphLayout,
  type GraphNode,
} from './layout';
import { capNodes, flowBands, focusView, foldHubs, groupGrid } from './network';
import { treeLayout } from './tree';

/** 정해진 씨앗의 섞기(난수 없음) */
function shuffle<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 묶음 넷 · 상자 n · 선 m(자기 참조 몇 개 포함), 기록 번호 열쇠 */
function model(n: number, m: number) {
  const nodes: GraphNode[] = Array.from({ length: n }, (_, i) => ({
    id: 'id-' + ((i * 37) % n),
    key: 'TBL-' + ((i * 37) % n),
    label: '상자 ' + i,
    kind: '표',
    band: 'g' + (i % 4),
  }));
  const edges: GraphEdge[] = [];
  let seed = 11;
  while (edges.length < m) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const from = seed % n;
    const to = edges.length % 40 === 0 ? from : Math.floor(seed / n) % n;
    edges.push({
      id: 'e' + edges.length,
      from: 'id-' + from,
      to: 'id-' + to,
      number: edges.length + 1,
    });
  }
  const bands: GraphBand[] = [0, 1, 2, 3].map((g) => ({ id: 'g' + g, label: '묶음 ' + g }));
  return { nodes, edges, bands };
}

/** 비교용 — 상자 id 차례로 자리만 */
const spots = (layout: GraphLayout) =>
  layout.nodes
    .map((p) => `${p.id}@${p.x},${p.y}`)
    .sort()
    .join('|');
const lines = (layout: GraphLayout) =>
  layout.edges
    .map((e) => `${e.id}:${e.points.join(';')}`)
    .sort()
    .join('|');

function noOverlap(layout: GraphLayout) {
  const boxes = layout.nodes;
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      if (!apart) return `${a.id} ↔ ${b.id}`;
    }
  }
  return null;
}

const ARRANGERS: Array<[string, (n: GraphNode[], e: GraphEdge[], b: GraphBand[]) => GraphLayout]> =
  [
    ['띠 배치', (n, e, b) => layoutGraph(n, e, b, { orientation: 'rows', wrap: 8 })],
    ['띠 배치(칸 방향)', (n, e, b) => layoutGraph(n, e, b, { orientation: 'columns', wrap: 6 })],
    ['묶음 격자', (n, e, b) => groupGrid(n, e, b, { width: 1600 })],
    [
      '흐름',
      (n, e) => {
        const flow = flowBands(n, e);
        return layoutGraph(flow.nodes, e, flow.bands, { orientation: 'rows', wrap: 10 });
      },
    ],
    [
      '나무',
      (n) =>
        treeLayout(
          n,
          new Map(
            n.map((x) => [
              x.id,
              x.id === 'id-0' ? null : 'id-' + Math.floor(Number(x.id.slice(3)) / 4),
            ]),
          ),
        ),
    ],
  ];

for (const [name, arrange] of ARRANGERS) {
  test(`${name} — 같은 입력 = 같은 좌표 · 입력 차례를 섞어도 같은 출력 · 상자 겹침 0`, () => {
    const { nodes, edges, bands } = model(70, 160);
    const first = arrange(nodes, edges, bands);
    const again = arrange(nodes, edges, bands);
    expect(spots(again)).toBe(spots(first));
    expect(lines(again)).toBe(lines(first));
    for (const seed of [3, 7, 101]) {
      const mixed = arrange(shuffle(nodes, seed), shuffle(edges, seed + 1), bands);
      expect(spots(mixed)).toBe(spots(first));
      expect(lines(mixed)).toBe(lines(first));
    }
    expect(first.nodes).toHaveLength(70);
    expect(noOverlap(first)).toBeNull();
  });
}

test('그리는 수 — 상자 70 · 173에서 배치기마다 계산 시간(이 PC, 다섯 번의 가운데 값)', () => {
  const rows: string[] = [];
  for (const [n, m] of [
    [70, 160],
    [173, 387],
  ] as const) {
    const { nodes, edges, bands } = model(n, m);
    for (const [name, arrange] of ARRANGERS) {
      const times: number[] = [];
      for (let k = 0; k < 5; k += 1) {
        const started = performance.now();
        arrange(nodes, edges, bands);
        times.push(performance.now() - started);
      }
      times.sort((a, b) => a - b);
      rows.push(`${name} 상자 ${n} · 선 ${m}: ${times[2].toFixed(1)}ms`);
    }
  }
  console.info(rows.join('\n'));
  expect(rows).toHaveLength(10);
});

test('묶음 격자 — 상자는 제 묶음 틀 안, 기록 번호 끝에 더한 상자는 같은 묶음의 기존 자리를 옮기지 않는다', () => {
  const { nodes, edges, bands } = model(30, 40);
  const before = groupGrid(nodes, edges, bands, { width: 1600 });
  for (const p of before.nodes) {
    const box = before.bands.find((b) => b.id === p.band)!;
    expect(p.x).toBeGreaterThanOrEqual(box.x);
    expect(p.x + p.w).toBeLessThanOrEqual(box.x + box.w);
    expect(p.y + p.h).toBeLessThanOrEqual(box.y + box.h);
  }
  const added = groupGrid(
    [...nodes, { id: 'new', key: 'TBL-999', label: '새 상자', kind: '표', band: 'g3' }],
    edges,
    bands,
    { width: 1600 },
  );
  const at = (l: GraphLayout, id: string) => l.nodes.find((p) => p.id === id)!;
  for (const p of before.nodes.filter((x) => x.band === 'g3')) {
    const q = at(added, p.id);
    const frame = (l: GraphLayout) => l.bands.find((b) => b.id === 'g3')!;
    expect([q.x - frame(added).x, q.y - frame(added).y]).toEqual([
      p.x - frame(before).x,
      p.y - frame(before).y,
    ]);
  }
});

test('허브 — 참조받는 선이 문턱 이상이면 선을 빼고 반대 끝에 꼬리표, 중심이면 그린다, 자기 참조는 세지 않는다', () => {
  const edges: GraphEdge[] = [
    ...['a', 'b', 'c', 'd'].map((x, i) => ({ id: 'h' + i, from: x, to: 'hub', number: i + 1 })),
    { id: 'self', from: 'hub', to: 'hub', number: 9 },
    { id: 'x', from: 'a', to: 'b', number: 10 },
  ];
  const names = new Map([['hub', '기록']]);
  const fold = foldHubs(edges, 4, names);
  expect([...fold.hubs]).toEqual(['hub']);
  expect(fold.edges.map((e) => e.id)).toEqual(['self', 'x']);
  expect(fold.tags.get('a')).toEqual(['↑ 기록']);
  expect(foldHubs(edges, 5, names).hubs.size).toBe(0);
  const centered = foldHubs(edges, 4, names, { center: 'hub' });
  expect(centered.edges).toHaveLength(6);
  const many = foldHubs(
    ['p', 'q', 'r', 's'].flatMap((hub, k) =>
      ['a', 'b'].map((x, i) => ({ id: hub + x, from: x, to: hub, number: k * 2 + i + 1 })),
    ),
    2,
    new Map(),
  );
  expect(many.tags.get('a')).toEqual(['↑ p · q 외 2']);
});

test('중심 보기 1단계 — 중심과 바로 이어진 상자와 그 사이 선만', () => {
  const { nodes, edges } = model(20, 30);
  const center = edges[3].from;
  const view = focusView(nodes, edges, center);
  const near = new Set(
    edges.flatMap((e) => (e.from === center ? [e.to] : e.to === center ? [e.from] : [])),
  );
  expect(new Set(view.nodes.map((n) => n.id))).toEqual(new Set([center, ...near]));
  for (const e of view.edges) {
    expect(near.has(e.from) || e.from === center).toBe(true);
    expect(near.has(e.to) || e.to === center).toBe(true);
  }
  expect(focusView(nodes, edges, null).nodes).toHaveLength(20);
});

test('상한과 접기 — 범위 밖 이웃을 묶음마다 하나로, 그다음 관계 없는 상자를 하나로, 그래도 넘으면 over', () => {
  const nodes: GraphNode[] = [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: 'in' + i,
      label: 'in' + i,
      kind: '표',
      band: 'A',
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      id: 'out' + i,
      label: 'out' + i,
      kind: '표',
      band: 'B',
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      id: 'lone' + i,
      label: 'lone' + i,
      kind: '표',
      band: 'A',
    })),
  ];
  const edges: GraphEdge[] = [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: 'e' + i,
      from: 'in' + i,
      to: 'out' + (i % 4),
      number: i + 1,
    })),
  ];
  const outside = new Set(['out0', 'out1', 'out2', 'out3']);
  const one = capNodes(nodes, edges, 10, { outside, bandLabel: (b) => b + ' 영역' });
  expect(one.over).toBe(false);
  expect(one.nodes).toHaveLength(10);
  expect(one.nodes.find((n) => n.id === 'fold:B')?.label).toBe('B 영역 밖 이웃 4');
  expect(one.edges.every((e) => e.to === 'fold:B')).toBe(true);
  expect(one.edges).toHaveLength(6);
  const two = capNodes(nodes, edges, 8, { outside });
  expect(two.nodes.map((n) => n.id)).toContain('fold:none');
  expect(two.nodes).toHaveLength(8);
  expect(capNodes(nodes, edges, 5, { outside }).over).toBe(true);
  const opened = capNodes(nodes, edges, 10, { outside, open: new Set(['fold:B']) });
  expect(opened.nodes.map((n) => n.id)).not.toContain('fold:B');
  expect(capNodes(nodes, edges, 50).folded.size).toBe(0);
});

test('흐름 — 들어오는 선이 없는 상자가 첫 층, 되돌아가는 선은 층을 세는 데서 빼고 표시한다', () => {
  const nodes: GraphNode[] = ['s', 'a', 'b', 'c'].map((id) => ({
    id,
    label: id,
    kind: '화면',
    band: '',
  }));
  const edges: GraphEdge[] = [
    { id: '1', from: 's', to: 'a', number: 1 },
    { id: '2', from: 'a', to: 'b', number: 2 },
    { id: '3', from: 'b', to: 'a', number: 3 },
    { id: '4', from: 's', to: 'c', number: 4 },
    { id: '5', from: 'c', to: 'b', number: 5 },
  ];
  const flow = flowBands(nodes, edges);
  const layer = Object.fromEntries(flow.nodes.map((n) => [n.id, n.band]));
  expect(layer).toEqual({ s: 'layer:0', a: 'layer:1', c: 'layer:1', b: 'layer:2' });
  expect([...flow.back]).toEqual(['3']);
  expect(flow.bands.map((b) => b.label)).toEqual(['1단계', '2단계', '3단계']);
});

test('나무 — 부모는 자식들의 가운데, 깊이마다 한 줄, 접은 갈래는 꼬리표 +n', () => {
  const nodes: GraphNode[] = ['r', 'a', 'b', 'a1', 'a2', 'b1'].map((id) => ({
    id,
    label: id,
    kind: '메뉴',
    band: '',
  }));
  const parent = new Map([
    ['a', 'r'],
    ['b', 'r'],
    ['a1', 'a'],
    ['a2', 'a'],
    ['b1', 'b'],
  ]);
  const tree = treeLayout(nodes, parent);
  const at = (id: string) => tree.nodes.find((p) => p.id === id)!;
  expect(at('a').x).toBe((at('a1').x + at('a2').x) / 2);
  expect(at('a1').y).toBe(at('b1').y);
  expect(at('r').y).toBeLessThan(at('a').y);
  expect(tree.edges).toHaveLength(5);
  const folded = treeLayout(nodes, parent, { collapsed: new Set(['a']) });
  expect(folded.nodes.map((p) => p.id).sort()).toEqual(['a', 'b', 'b1', 'r']);
  expect(folded.nodes.find((p) => p.id === 'a')?.tags).toEqual(['접은 갈래 +2']);
});

test('흐름의 되돌아가는 선은 그림 밖(왼쪽) 통로로 돌고, 다른 것은 그만큼 밀린다', () => {
  const nodes: GraphNode[] = ['s', 'a', 'b'].map((id) => ({
    id,
    label: id,
    kind: '화면',
    band: '',
  }));
  const edges: GraphEdge[] = [
    { id: '1', from: 's', to: 'a', number: 1 },
    { id: '2', from: 'a', to: 'b', number: 2 },
    { id: '3', from: 'b', to: 'a', number: 3 },
  ];
  const flow = flowBands(nodes, edges);
  const plain = layoutGraph(flow.nodes, edges, flow.bands, { orientation: 'rows' });
  const routed = layoutGraph(flow.nodes, edges, flow.bands, {
    orientation: 'rows',
    back: flow.back,
  });
  const back = routed.edges.find((e) => e.id === '3')!;
  const left = Math.min(...routed.nodes.map((p) => p.x));
  expect(back.points[1][0]).toBeLessThan(left);
  expect(back.points[1][0]).toBeGreaterThan(0);
  expect(left).toBeGreaterThan(Math.min(...plain.nodes.map((p) => p.x)));
});
