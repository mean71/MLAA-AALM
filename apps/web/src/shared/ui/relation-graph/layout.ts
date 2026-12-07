/**
 * 관계 그림의 배치 계산 — 띠(층)마다 상자를 한 줄(wrap을 주면 여러 줄 격자)로 놓고, 띠 사이를 선이 지나게 한다. 그림은 이 결과로 그리고 저장하지 않는다.
 *
 * - 띠: 받은 차례 그대로(상자가 없는 띠는 뺀다). 줄 방향(rows)이면 띠가 위에서 아래로, 칸 방향(columns)이면 왼쪽에서 오른쪽으로 놓인다
 * - 띠 안 차례: 받은 차례에서 시작해 앞 띠 · 뒤 띠의 이웃이 놓인 자리의 평균으로 두 번 고른다(선이 덜 엇갈리게). 이웃이 없는 상자는 반 칸 뒤로 물러선다
 * - 선: 띠 사이 통로로만 다니는 꺾은선. 같은 통로의 선은 간격을 띄우고, 번호는 통로 위 가운데에 둔다 자기 참조는 상자 오른쪽의 고리
 * - 종류에 묶이지 않는다 — 아키텍처 뷰 · 데이터 관계 · 상세 설계 그림이 같은 계산을 쓴다
 */

export type GraphTone = 'person' | 'system' | 'external' | 'container' | 'node' | 'store' | 'plain';

export interface GraphNode {
  id: string;
  /** 상자 이름 */
  label: string;
  /** 종류 글 — 색만으로 가르지 않게 상자에 늘 적는다(예: 「사람」 · 「컨테이너: 서버 앱」) */
  kind: string;
  /** 둘째 줄(기술 · 환경 등) — 없으면 비움 */
  sub?: string;
  /** 놓일 띠 */
  band: string;
  tone?: GraphTone;
  /** 채울 칸이 빈 상자의 표지 글(예: 「기술 미정」) — 없으면 표지 없음 */
  mark?: string;
  /** 상자 아래쪽 꼬리표 글(예: 접은 허브 「↑ 기록」) — 판정 · 선 빼기는 쓰는 화면이 하고 부품은 글만 그린다 */
  tags?: readonly string[];
}

/** 선 끝 모양 — one = 막대 하나, many = 까마귀발. 없으면 끝에 화살표 */
export type EdgeEnd = 'one' | 'many';

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  /** 선 위 번호 — 짝이 되는 표의 줄 번호 */
  number: number;
  /** 선의 뜻(대체 글 · 표) */
  label?: string;
  /**
   * 선 끝 표기(데이터 관계 등) — from · to 끝의 모양, optional이면 to 끝에 빈 동그라미(선택 관계), dashed면 점선(비식별 관계).
   * 없으면 지금처럼 to 끝 화살표
   */
  ends?: { from?: EdgeEnd; to?: EdgeEnd; optional?: boolean; dashed?: boolean };
}

export interface GraphBand {
  id: string;
  label: string;
}

export type Orientation = 'rows' | 'columns';

export interface LayoutOptions {
  orientation: Orientation;
  boxWidth?: number;
  boxHeight?: number;
  /** 띠 안 상자 사이 */
  gap?: number;
  /** 띠 사이 통로 */
  lane?: number;
  /** 띠 머리(이름) 자리 */
  head?: number;
  /** 띠 한 줄에 놓는 상자 수의 상한 — 넘치면 띠 안에서 줄을 바꾼다(없으면 한 줄) */
  wrap?: number;
}

export interface PlacedNode extends GraphNode {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacedBand extends GraphBand {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacedEdge extends GraphEdge {
  /** 꺾은선의 점 */
  points: Array<[number, number]>;
  /** 번호 원의 자리 */
  at: [number, number];
}

export interface GraphLayout {
  nodes: PlacedNode[];
  bands: PlacedBand[];
  edges: PlacedEdge[];
  width: number;
  height: number;
}

const PAD = 16;

/** 띠 안 차례 — 이웃이 놓인 자리의 평균(없으면 지금 자리) */
function order(
  groups: string[][],
  edges: readonly GraphEdge[],
  bandOf: Map<string, number>,
): string[][] {
  const result = groups.map((g) => [...g]);
  const slot = new Map<string, number>();
  const place = () => result.forEach((g) => g.forEach((id, i) => slot.set(id, i)));
  place();
  const neighbors = new Map<string, string[]>();
  for (const e of edges) {
    if (!bandOf.has(e.from) || !bandOf.has(e.to) || e.from === e.to) continue;
    neighbors.set(e.from, [...(neighbors.get(e.from) ?? []), e.to]);
    neighbors.set(e.to, [...(neighbors.get(e.to) ?? []), e.from]);
  }
  const sweep = (indices: number[], before: (band: number, other: number) => boolean) => {
    for (const b of indices) {
      const score = new Map<string, number>();
      for (const id of result[b]) {
        const near = (neighbors.get(id) ?? []).filter((n) => before(b, bandOf.get(n) ?? b));
        score.set(
          id,
          near.length
            ? near.reduce((s, n) => s + (slot.get(n) ?? 0), 0) / near.length
            : (slot.get(id) ?? 0) + 0.5,
        );
      }
      result[b].sort((a, c) => (score.get(a) ?? 0) - (score.get(c) ?? 0));
      place();
    }
  };
  const forward = result.map((_, i) => i).slice(1);
  const backward = result
    .map((_, i) => i)
    .reverse()
    .slice(1);
  sweep(forward, (band, other) => other < band);
  sweep(backward, (band, other) => other > band);
  return result;
}

export function layoutGraph(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  bands: readonly GraphBand[],
  options: LayoutOptions,
): GraphLayout {
  const w = options.boxWidth ?? 184;
  const h = options.boxHeight ?? 64;
  const gap = options.gap ?? 24;
  const lane = options.lane ?? 72;
  const head = options.head ?? (options.orientation === 'rows' ? 88 : 32);
  const rows = options.orientation === 'rows';
  const known = new Set(nodes.map((n) => n.id));
  const used = bands.filter((b) => nodes.some((n) => n.band === b.id));
  // 띠가 정해지지 않은 상자는 맨 끝 띠 하나에 모은다(버리지 않는다)
  const orphans = nodes.filter((n) => !used.some((b) => b.id === n.band));
  const allBands = orphans.length ? [...used, { id: '', label: '' }] : used;
  const bandIndex = new Map(allBands.map((b, i) => [b.id, i]));
  const bandOf = new Map(
    nodes.map((n) => [n.id, bandIndex.get(used.some((b) => b.id === n.band) ? n.band : '') ?? 0]),
  );
  const groups = allBands.map((_, i) =>
    nodes.filter((n) => bandOf.get(n.id) === i).map((n) => n.id),
  );
  const ordered = order(groups, edges, bandOf);
  // 한 띠의 한 줄에 놓는 상자 수 — 넘치면 띠 안에서 줄을 바꾼다(격자). 큰 그림(상자 수십)에서 띠가 옆으로 끝없이 길어지지 않게
  const wrap = Math.max(1, options.wrap ?? Math.max(1, ...groups.map((g) => g.length)));
  const perLine = (g: string[]) => Math.min(g.length, wrap);
  const most = Math.max(1, ...ordered.map(perLine));
  const span = most * (rows ? w : h) + (most - 1) * gap;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const placed: PlacedNode[] = [];
  const placedBands: PlacedBand[] = [];
  // 띠의 두께(줄 수에 따라) · 띠가 시작하는 자리
  const thick = ordered.map((g) => {
    const k = Math.max(1, Math.ceil(g.length / wrap));
    return k * (rows ? h : w) + (k - 1) * gap + 2 * PAD;
  });
  const offsets: number[] = [];
  thick.reduce((at, size, i) => {
    offsets[i] = at;
    return at + size + lane;
  }, 0);
  /** 띠 g 뒤의 통로가 시작하는 자리 */
  const gapStart = (g: number) => offsets[g] + thick[g];
  ordered.forEach((group, b) => {
    const offset = offsets[b];
    const band = allBands[b];
    placedBands.push(
      rows
        ? { ...band, x: 0, y: offset, w: head + span + 2 * PAD, h: thick[b] }
        : { ...band, x: offset, y: 0, w: thick[b], h: head + span + 2 * PAD },
    );
    group.forEach((id, i) => {
      const node = byId.get(id);
      if (!node) return;
      const line = Math.floor(i / wrap);
      const inLine = Math.min(wrap, group.length - line * wrap);
      const run = inLine * (rows ? w : h) + (inLine - 1) * gap;
      const start = head + PAD + (span - run) / 2;
      const along = start + (i % wrap) * ((rows ? w : h) + gap);
      const across = offset + PAD + line * ((rows ? h : w) + gap);
      placed.push(
        rows ? { ...node, x: along, y: across, w, h } : { ...node, x: across, y: along, w, h },
      );
    });
  });
  const at = new Map(placed.map((n) => [n.id, n]));
  // 통로마다 지나는 선 수 — 선 사이를 띄운다
  const used2 = new Map<string, number>();
  const take = (key: string) => {
    const n = used2.get(key) ?? 0;
    used2.set(key, n + 1);
    return n;
  };
  const step = 8;
  const placedEdges: PlacedEdge[] = [];
  for (const e of edges) {
    if (!known.has(e.from) || !known.has(e.to)) continue;
    const a = at.get(e.from);
    const c = at.get(e.to);
    if (!a || !c) continue;
    const ba = bandOf.get(e.from) ?? 0;
    const bc = bandOf.get(e.to) ?? 0;
    let points: Array<[number, number]>;
    if (e.from === e.to) {
      // 자기 참조 — 상자 오른쪽 위에서 나가 오른쪽 변으로 돌아오는 고리, 여럿이면 바깥으로 겹친다
      const k = take('self' + e.from) * step;
      const out = 16 + k;
      const top = Math.max(2, a.y - out);
      points = [
        [a.x + w - 20, a.y],
        [a.x + w - 20, top],
        [a.x + w + out, top],
        [a.x + w + out, a.y + h / 2],
        [a.x + w, a.y + h / 2],
      ];
    } else if (rows) {
      const ax = a.x + w / 2;
      const cx = c.x + w / 2;
      if (ba === bc) {
        // 같은 띠 — 띠 위 통로로 돌아간다
        const y = a.y - PAD - 6 - take('r' + ba + 'u') * step;
        points = [
          [ax, a.y],
          [ax, y],
          [cx, y],
          [cx, c.y],
        ];
      } else {
        const down = bc > ba;
        const gapIndex = down ? bc - 1 : bc;
        const top = gapStart(gapIndex);
        const y = top + lane / 2 + (take('r' + gapIndex) - 1) * step;
        points = [
          [ax, down ? a.y + h : a.y],
          [ax, y],
          [cx, y],
          [cx, down ? c.y : c.y + h],
        ];
      }
    } else {
      const ay = a.y + h / 2;
      const cy = c.y + h / 2;
      if (ba === bc) {
        const x = a.x + w + PAD + 6 + take('c' + ba + 'r') * step;
        points = [
          [a.x + w, ay],
          [x, ay],
          [x, cy],
          [c.x + w, cy],
        ];
      } else {
        const right = bc > ba;
        const gapIndex = right ? bc - 1 : bc;
        const left = gapStart(gapIndex);
        const x = left + lane / 2 + (take('c' + gapIndex) - 1) * step;
        points = [
          [right ? a.x + w : a.x, ay],
          [x, ay],
          [x, cy],
          [right ? c.x : c.x + w, cy],
        ];
      }
    }
    const [p1, p2] = [points[1], points[2]];
    placedEdges.push({ ...e, points, at: [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2] });
  }
  // 고리 선이 띠 밖으로 나가도 잘리지 않게 선의 꺾는 점까지 넣어 잰다
  const corners = placedEdges.flatMap((e) => e.points);
  const width = Math.max(0, ...placedBands.map((b) => b.x + b.w), ...corners.map((p) => p[0] + 4));
  const height = Math.max(0, ...placedBands.map((b) => b.y + b.h), ...corners.map((p) => p[1] + 4));
  return { nodes: placed, bands: placedBands, edges: placedEdges, width, height };
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * 키보드로 상자 사이를 옮길 때 다음 상자 — 그 방향에 있는 상자 가운데 가장 가까운 것(가는 방향 거리 + 옆 거리). 없으면 그대로.
 */
export function nextNode(
  nodes: readonly PlacedNode[],
  fromId: string | null,
  direction: Direction,
): string | null {
  if (!nodes.length) return null;
  const from = nodes.find((n) => n.id === fromId) ?? null;
  if (!from) return nodes[0].id;
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  let best: { id: string; score: number } | null = null;
  for (const n of nodes) {
    if (n.id === from.id) continue;
    const dx = n.x + n.w / 2 - cx;
    const dy = n.y + n.h / 2 - cy;
    const ahead =
      direction === 'right'
        ? dx > 1
        : direction === 'left'
          ? dx < -1
          : direction === 'down'
            ? dy > 1
            : dy < -1;
    if (!ahead) continue;
    const main = direction === 'left' || direction === 'right' ? Math.abs(dx) : Math.abs(dy);
    const side = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
    const score = main + side;
    if (!best || score < best.score) best = { id: n.id, score };
  }
  return best ? best.id : from.id;
}

/** 고른 상자의 이웃(선으로 이어진 상자)과 그 선 */
export function neighborhood(
  edges: readonly GraphEdge[],
  id: string | null,
): { nodes: Set<string>; edges: Set<string> } {
  const nodes = new Set<string>();
  const lines = new Set<string>();
  if (!id) return { nodes, edges: lines };
  for (const e of edges) {
    if (e.from === id || e.to === id) {
      lines.add(e.id);
      nodes.add(e.from === id ? e.to : e.from);
    }
  }
  return { nodes, edges: lines };
}
