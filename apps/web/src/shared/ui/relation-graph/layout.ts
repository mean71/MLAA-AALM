/**
 * ② 배치기 — 띠(층) 배치. 관계 그림의 배치 계산 — 띠(층)마다 상자를 한 줄(wrap을 주면 여러 줄 격자)로 놓고, 띠 사이를 선이 지나게 한다. 그림은 이 결과로 그리고 저장하지 않는다.
 *
 * - 띠: 받은 차례 그대로(상자가 없는 띠는 뺀다). 줄 방향(rows)이면 띠가 위에서 아래로, 칸 방향(columns)이면 왼쪽에서 오른쪽으로 놓인다
 * - 띠 안 차례: 받은 차례에서 시작해 앞 띠 · 뒤 띠의 이웃이 놓인 자리의 평균으로 두 번 고른다(선이 덜 엇갈리게). 이웃이 없는 상자는 반 칸 뒤로 물러선다
 * - 선: 띠 사이 통로로만 다니는 꺾은선. 같은 통로의 선은 간격을 띄우고, 번호는 통로 위 가운데에 둔다. 자기 참조는 상자 오른쪽의 고리
 * - 같은 자료 = 같은 배치: 난수 · 시계 없음, 상자는 정렬 열쇠(`key` — 기록 번호, 없으면 id) · 선은 번호 → id 차례로 먼저 줄 세운다(받은 차례에 기대지 않음)
 * - 종류에 묶이지 않는다 — 아키텍처 뷰 · 데이터 관계 · 상세 설계 그림이 같은 계산을 쓴다
 */

export type GraphTone =
  | 'person'
  | 'system'
  | 'external'
  | 'container'
  | 'node'
  | 'store'
  | 'plain'
  /** 접은 묶음(상한을 넘어 접은 상자들 · 접은 갈래) — 누르면 쓰는 화면이 펼친다 */
  | 'fold';

export interface GraphNode {
  id: string;
  /** 정렬 열쇠 — 기록 번호(예: 「AEL-12」). 없으면 id. 같은 띠 안 처음 차례와 동률 깨기에 쓴다 */
  key?: string | number;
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
  /** 꼬리표 항목 전부 — tags가 줄로 이어 쓰고 「+n」으로 줄였을 때, 고르면 펼쳐 보이는 목록(무리 배치가 채움) */
  tagsAll?: readonly string[];
  /** 상자 위 3px 띠의 색(CSS 값 — 토큰 변수) — 종류를 색으로도 보일 때. 글(kind)은 늘 함께 */
  stripe?: string;
  /** 상자 바깥 점선 고리의 색(CSS 값 — 토큰 변수) — 덜 끝난 상자(예: 물리에 없음) */
  ring?: string;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  /** 선 위 번호 — 짝이 되는 표의 줄 번호 */
  number: number;
  /** 선의 뜻(대체 글 · 표) */
  label?: string;
  /** 선 위 짧은 글(예: 「HTTPS 443」) — 그림 면이 자세함이 충분할 때만 번호 옆에 보인다 */
  short?: string;
  /**
   * ③ 표기 고리 — 선 끝 표지의 이름(쓰는 화면이 `notation`으로 준 표지 가운데 하나). 없으면 끝에 기본 화살표, `end: null`이면 끝 표지 없음.
   * 표기(까마귀발 등)의 모양은 부품이 갖지 않는다 — 그림 종류의 모듈이 짓는다
   */
  marks?: { start?: string; end?: string | null; dashed?: boolean };
  /** 선 굵기의 무게(예: 두 영역 사이 관계 수) — 없으면 1 */
  weight?: number;
  /** 어긋남 표지(예: 외래 키 없는 관계) — 경고 색 점선 */
  warn?: boolean;
  /** 선 색(CSS 값 — 토큰 변수) — 쓰는 화면이 선을 색으로 가를 때. 고름 · 경고가 먼저 */
  color?: string;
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
  /** 그림 밖 통로로 돌릴 선(흐름의 되돌아가는 선 — `flowBands`의 `back`). 줄 방향이면 왼쪽, 칸 방향이면 위쪽 통로 */
  back?: ReadonlySet<string>;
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

/** 정렬 열쇠 비교 — 숫자 부분은 수로(AEL-2 < AEL-10) */
export function compareKey(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en', { numeric: true });
}

/** 상자를 정렬 열쇠 → id 차례로 */
export function sortNodes<T extends GraphNode>(nodes: readonly T[]): T[] {
  return [...nodes].sort(
    (a, b) => compareKey(a.key ?? a.id, b.key ?? b.id) || compareKey(a.id, b.id),
  );
}

/** 선을 번호 → id 차례로 */
export function sortEdges<T extends GraphEdge>(edges: readonly T[]): T[] {
  return [...edges].sort((a, b) => a.number - b.number || compareKey(a.id, b.id));
}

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
  givenNodes: readonly GraphNode[],
  givenEdges: readonly GraphEdge[],
  bands: readonly GraphBand[],
  options: LayoutOptions,
): GraphLayout {
  const nodes = sortNodes(givenNodes);
  const edges = sortEdges(givenEdges);
  const w = options.boxWidth ?? 184;
  const h = options.boxHeight ?? 64;
  const gap = options.gap ?? 24;
  const lane = options.lane ?? 72;
  // 띠 이름은 띠 안 왼쪽 위 한 줄 — 줄 방향이면 띠 두께(세로)에 이름 줄을 더하고 옆 폭은 먹지 않는다
  const head = options.head ?? (options.orientation === 'rows' ? 0 : 32);
  const title = options.orientation === 'rows' ? 20 : 0;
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
    return k * (rows ? h : w) + (k - 1) * gap + 2 * PAD + title;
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
      const across = offset + PAD + title + line * ((rows ? h : w) + gap);
      placed.push(
        rows ? { ...node, x: along, y: across, w, h } : { ...node, x: across, y: along, w, h },
      );
    });
  });
  // 그림 밖 통로 — 되돌아가는 선마다 한 줄씩 자리를 비우고 모든 것을 그만큼 민다
  const backList = edges.filter((e) => options.back?.has(e.id) && e.from !== e.to);
  const margin = backList.length ? 16 + backList.length * 8 : 0;
  if (margin) {
    for (const item of [...placed, ...placedBands]) {
      if (rows) item.x += margin;
      else item.y += margin;
    }
  }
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
    const backAt = margin ? backList.indexOf(e) : -1;
    if (backAt >= 0) {
      const lane = margin - 8 - backAt * 8;
      points = rows
        ? [
            [a.x, a.y + h / 2],
            [lane, a.y + h / 2],
            [lane, c.y + h / 2],
            [c.x, c.y + h / 2],
          ]
        : [
            [a.x + w / 2, a.y],
            [a.x + w / 2, lane],
            [c.x + w / 2, lane],
            [c.x + w / 2, c.y],
          ];
    } else if (e.from === e.to) {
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
