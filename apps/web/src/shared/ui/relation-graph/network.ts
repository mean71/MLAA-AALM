/**
 * ② 배치기 — 관계망(ERD · 맥락 · 컨테이너 · 배포 · 유스케이스 · 의존 그림이 함께 씀). 모두 순수 함수다.
 *
 * - 같은 자료 = 같은 출력: 난수 · 시계 없음, 상자는 정렬 열쇠(기록 번호) → id, 선은 번호 → id 차례로 먼저 줄 세운다
 * - 그림 종류의 표기(까마귀발 · 테이블 상자 등)와 화면의 일(주제 영역 지도 · 보기 단계)은 여기 두지 않는다
 *
 * 든 것: 묶음 격자 배치(`groupGrid`) · 허브 판정과 꼬리표(`foldHubs`) · 중심 보기 1단계(`focusView`) ·
 * 상자 수 상한과 접기(`capNodes`) · 흐름의 층 나눔(`flowBands`)
 */
import {
  compareKey,
  sortEdges,
  sortNodes,
  type GraphBand,
  type GraphEdge,
  type GraphLayout,
  type GraphNode,
  type PlacedBand,
  type PlacedEdge,
  type PlacedNode,
} from './layout';

const PAD = 16;

export interface GridOptions {
  /** 그림 칸의 폭 — 묶음 기둥 수를 정한다 */
  width: number;
  boxWidth?: number;
  boxHeight?: number;
  gap?: number;
  /** 묶음 머리(이름) 높이 */
  head?: number;
  /** 묶음 안 한 줄의 상자 수 상한(없으면 상자 수의 제곱근 올림, 2 ~ 6) */
  columns?: number;
}

/**
 * 묶음 격자 — 묶음(`band`)마다 상자를 정렬 열쇠 차례로 격자에 놓고, 묶음은 받은 차례로 가장 낮은 기둥에 쌓는다.
 * 새 상자가 기록 번호 끝에 오면 같은 묶음 안의 기존 상자는 제자리다(묶음 높이가 늘면 아래 묶음만 밀림).
 * 선은 두 상자의 놓인 방향으로 붙는 변을 고르고 가운데서 한 번 꺾는다. 상자를 뚫는 선은 피하지 않는다
 */
export function groupGrid(
  givenNodes: readonly GraphNode[],
  givenEdges: readonly GraphEdge[],
  bands: readonly GraphBand[],
  options: GridOptions,
): GraphLayout {
  const w = options.boxWidth ?? 184;
  const h = options.boxHeight ?? 64;
  const gap = options.gap ?? 24;
  const head = options.head ?? 32;
  const nodes = sortNodes(givenNodes);
  const edges = sortEdges(givenEdges);
  const known = bands.filter((b) => nodes.some((n) => n.band === b.id));
  const rest = nodes.filter((n) => !known.some((b) => b.id === n.band));
  const groups: Array<{ band: GraphBand; members: GraphNode[] }> = known.map((band) => ({
    band,
    members: nodes.filter((n) => n.band === band.id),
  }));
  if (rest.length) groups.push({ band: { id: '', label: '' }, members: rest });

  const sizes = groups.map(({ members }) => {
    const cols = Math.max(
      1,
      Math.min(
        members.length,
        options.columns ?? Math.min(6, Math.max(2, Math.ceil(Math.sqrt(members.length)))),
      ),
    );
    const rows = Math.ceil(members.length / cols);
    return {
      cols,
      rows,
      w: cols * w + (cols - 1) * gap + 2 * PAD,
      h: head + rows * h + (rows - 1) * gap + 2 * PAD,
    };
  });
  const widest = Math.max(1, ...sizes.map((s) => s.w));
  const pillars = Math.max(1, Math.floor((options.width + gap) / (widest + gap)));
  const height = new Array<number>(pillars).fill(0);
  const placed: PlacedNode[] = [];
  const placedBands: PlacedBand[] = [];
  groups.forEach(({ band, members }, g) => {
    const size = sizes[g];
    // 가장 낮은 기둥(같으면 왼쪽)
    let pillar = 0;
    height.forEach((v, i) => {
      if (v < height[pillar]) pillar = i;
    });
    const x = pillar * (widest + gap);
    const y = height[pillar];
    height[pillar] = y + size.h + gap;
    placedBands.push({ ...band, x, y, w: size.w, h: size.h });
    members.forEach((node, i) => {
      placed.push({
        ...node,
        x: x + PAD + (i % size.cols) * (w + gap),
        y: y + head + PAD + Math.floor(i / size.cols) * (h + gap),
        w,
        h,
      });
    });
  });
  const at = new Map(placed.map((n) => [n.id, n]));
  const loops = new Map<string, number>();
  const placedEdges: PlacedEdge[] = [];
  for (const e of edges) {
    const a = at.get(e.from);
    const c = at.get(e.to);
    if (!a || !c) continue;
    let points: Array<[number, number]>;
    if (a === c) {
      const k = loops.get(a.id) ?? 0;
      loops.set(a.id, k + 1);
      const out = 16 + k * 8;
      const top = Math.max(2, a.y - out);
      points = [
        [a.x + w - 20, a.y],
        [a.x + w - 20, top],
        [a.x + w + out, top],
        [a.x + w + out, a.y + h / 2],
        [a.x + w, a.y + h / 2],
      ];
    } else if (a.x + w <= c.x || c.x + w <= a.x) {
      // 좌우로 떨어짐 — 옆 변에서 나가 가운데서 꺾음
      const right = c.x > a.x;
      const sx = right ? a.x + w : a.x;
      const ex = right ? c.x : c.x + w;
      const mid = (sx + ex) / 2;
      points = [
        [sx, a.y + h / 2],
        [mid, a.y + h / 2],
        [mid, c.y + h / 2],
        [ex, c.y + h / 2],
      ];
    } else {
      const down = c.y > a.y;
      const sy = down ? a.y + h : a.y;
      const ey = down ? c.y : c.y + h;
      const mid = (sy + ey) / 2;
      points = [
        [a.x + w / 2, sy],
        [a.x + w / 2, mid],
        [c.x + w / 2, mid],
        [c.x + w / 2, ey],
      ];
    }
    const [p1, p2] = [points[1], points[2]];
    placedEdges.push({ ...e, points, at: [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2] });
  }
  const corners = placedEdges.flatMap((e) => e.points);
  return {
    nodes: placed,
    bands: placedBands,
    edges: placedEdges,
    width: Math.max(0, ...placedBands.map((b) => b.x + b.w), ...corners.map((p) => p[0] + 4)),
    height: Math.max(0, ...placedBands.map((b) => b.y + b.h), ...corners.map((p) => p[1] + 4)),
  };
}

export interface HubFold {
  /** 허브로 판정한 상자 */
  hubs: Set<string>;
  /** 그릴 선(허브 쪽 선을 뺀 것) */
  edges: GraphEdge[];
  /** 상자마다 붙일 꼬리표 글(「↑ 허브 이름」 — 셋을 넘으면 이름 둘 + 「외 n」) */
  tags: Map<string, string[]>;
}

/**
 * 허브 판정과 꼬리표 — `side` 끝(기본 to — 참조받는 쪽)으로 이어진 선이 문턱 이상인 상자를 허브로 본다(자기 참조는 세지 않음).
 * 허브 쪽 선은 그리지 않고 반대 끝 상자에 꼬리표로 남긴다. 허브가 중심(`center`)이면 그 선은 그린다.
 * 허브가 그림에 없어도 꼬리표는 붙는다(이름은 `names`에서)
 */
export function foldHubs(
  edges: readonly GraphEdge[],
  threshold: number,
  names: ReadonlyMap<string, string>,
  options: { side?: 'from' | 'to'; center?: string | null } = {},
): HubFold {
  const side = options.side ?? 'to';
  const other = side === 'to' ? 'from' : 'to';
  const sorted = sortEdges(edges);
  const count = new Map<string, number>();
  for (const e of sorted) {
    if (e.from === e.to) continue;
    count.set(e[side], (count.get(e[side]) ?? 0) + 1);
  }
  const hubs = new Set([...count].filter(([, n]) => n >= threshold).map(([id]) => id));
  const kept: GraphEdge[] = [];
  const raw = new Map<string, string[]>();
  for (const e of sorted) {
    const hub = e[side];
    if (e.from !== e.to && hubs.has(hub) && hub !== options.center && e[other] !== options.center) {
      const list = raw.get(e[other]) ?? [];
      const name = names.get(hub) ?? hub;
      if (!list.includes(name)) list.push(name);
      raw.set(e[other], list);
    } else {
      kept.push(e);
    }
  }
  const tags = new Map<string, string[]>();
  for (const [id, list] of raw) {
    const sortedNames = [...list].sort((a, b) => compareKey(a, b));
    tags.set(
      id,
      sortedNames.length > 3
        ? [`↑ ${sortedNames[0]} · ${sortedNames[1]} 외 ${sortedNames.length - 2}`]
        : sortedNames.map((n) => `↑ ${n}`),
    );
  }
  return { hubs, edges: kept, tags };
}

/** 중심 보기 1단계 — 중심과 바로 이어진 상자, 그 사이 선만. 중심이 없으면 그대로 */
export function focusView<N extends GraphNode, E extends GraphEdge>(
  nodes: readonly N[],
  edges: readonly E[],
  center: string | null,
): { nodes: N[]; edges: E[] } {
  if (!center || !nodes.some((n) => n.id === center))
    return { nodes: [...nodes], edges: [...edges] };
  const keep = new Set([center]);
  for (const e of edges) {
    if (e.from === center) keep.add(e.to);
    if (e.to === center) keep.add(e.from);
  }
  return {
    nodes: nodes.filter((n) => keep.has(n.id)),
    edges: edges.filter((e) => keep.has(e.from) && keep.has(e.to)),
  };
}

export interface CapResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** 접은 묶음 id → 든 상자 id */
  folded: Map<string, string[]>;
  /** 접어도 상한을 넘음 — 그림 대신 표 보기 · 중심 보기를 안내한다 */
  over: boolean;
}

/**
 * 상자 수 상한과 접기 — 넘으면 차례로 접는다: ① `outside`에 든 상자(범위 밖 이웃)를 묶음(띠)마다 하나로
 * ② 선이 없는 상자를 「관계 없음」 하나로. 그래도 넘으면 `over`. `open`에 든 접은 묶음 id는 펼친 채 둔다.
 * 접은 묶음 상자의 id는 `fold:<띠>` · `fold:none`, 그 상자에 닿던 선은 묶음으로 옮겨 합친다
 */
export function capNodes(
  givenNodes: readonly GraphNode[],
  givenEdges: readonly GraphEdge[],
  limit: number,
  options: {
    outside?: ReadonlySet<string>;
    open?: ReadonlySet<string>;
    bandLabel?: (band: string) => string;
  } = {},
): CapResult {
  const nodes = sortNodes(givenNodes);
  const edges = sortEdges(givenEdges);
  const folded = new Map<string, string[]>();
  if (nodes.length <= limit) return { nodes, edges, folded, over: false };
  const into = new Map<string, string>();
  let count = nodes.length;
  const fold = (id: string, members: GraphNode[]) => {
    if (options.open?.has(id) || members.length < 2) return;
    folded.set(
      id,
      members.map((m) => m.id),
    );
    for (const m of members) into.set(m.id, id);
    count -= members.length - 1;
  };
  const outside = options.outside ?? new Set<string>();
  const bandsOut = [...new Set(nodes.filter((n) => outside.has(n.id)).map((n) => n.band))].sort(
    compareKey,
  );
  for (const band of bandsOut) {
    if (count <= limit) break;
    fold(
      `fold:${band}`,
      nodes.filter((n) => outside.has(n.id) && n.band === band),
    );
  }
  if (count > limit) {
    const linked = new Set(edges.filter((e) => e.from !== e.to).flatMap((e) => [e.from, e.to]));
    fold(
      'fold:none',
      nodes.filter((n) => !linked.has(n.id) && !into.has(n.id)),
    );
  }
  const shown: GraphNode[] = [];
  for (const n of nodes) {
    const group = into.get(n.id);
    if (!group) {
      shown.push(n);
    } else if (!shown.some((s) => s.id === group)) {
      const size = folded.get(group)!.length;
      const band = group === 'fold:none' ? n.band : group.slice(5);
      shown.push({
        id: group,
        key: n.key ?? n.id,
        label:
          group === 'fold:none'
            ? `관계 없음 ${size}`
            : `${options.bandLabel?.(band) ?? band} 밖 이웃 ${size}`,
        kind: '접은 묶음',
        band: n.band,
        tone: 'fold',
      });
    }
  }
  const merged = new Map<string, GraphEdge>();
  for (const e of edges) {
    const from = into.get(e.from) ?? e.from;
    const to = into.get(e.to) ?? e.to;
    const id = from === e.from && to === e.to ? e.id : `${from}>${to}`;
    if (!merged.has(id)) merged.set(id, { ...e, id, from, to });
  }
  return { nodes: shown, edges: [...merged.values()], folded, over: count > limit };
}

/**
 * 흐름의 층 나눔 — 들어오는 선이 없는 상자가 첫 층, 그 뒤는 가장 긴 길의 층.
 * 되돌아가는 선(순환)은 정렬 차례로 훑을 때 이미 지난 상자로 가는 선을 끊고 센다(그림에는 그대로 그림 — 층을 거슬러 감).
 * 결과의 띠를 `layoutGraph`에 넘기면 흐름 그림이 된다
 */
export function flowBands(
  givenNodes: readonly GraphNode[],
  givenEdges: readonly GraphEdge[],
  label: (layer: number) => string = (layer) => `${layer + 1}단계`,
): { nodes: GraphNode[]; bands: GraphBand[]; back: Set<string> } {
  const nodes = sortNodes(givenNodes);
  const edges = sortEdges(givenEdges).filter((e) => e.from !== e.to);
  const ids = new Set(nodes.map((n) => n.id));
  const out = new Map<string, GraphEdge[]>();
  const indeg = new Map(nodes.map((n) => [n.id, 0]));
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    out.set(e.from, [...(out.get(e.from) ?? []), e]);
    indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  }
  // 깊이 먼저 훑어 되돌아가는 선을 찾음(시작은 들어오는 선 없는 상자 → 나머지, 모두 정렬 차례)
  const state = new Map<string, 1 | 2>();
  const back = new Set<string>();
  const starts = [...nodes.filter((n) => indeg.get(n.id) === 0), ...nodes];
  for (const s of starts) {
    if (state.has(s.id)) continue;
    const stack: Array<[string, number]> = [[s.id, 0]];
    state.set(s.id, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const list = out.get(top[0]) ?? [];
      if (top[1] >= list.length) {
        state.set(top[0], 2);
        stack.pop();
        continue;
      }
      const e = list[top[1]++];
      const st = state.get(e.to);
      if (st === 1) back.add(e.id);
      else if (!st) {
        state.set(e.to, 1);
        stack.push([e.to, 0]);
      }
    }
  }
  // 가장 긴 길의 층 — 되돌아가는 선을 뺀 그래프는 순환이 없다
  const layer = new Map(nodes.map((n) => [n.id, 0]));
  const forward = edges.filter((e) => !back.has(e.id) && ids.has(e.from) && ids.has(e.to));
  for (let round = 0; round < nodes.length; round += 1) {
    let moved = false;
    for (const e of forward) {
      const next = (layer.get(e.from) ?? 0) + 1;
      if (next > (layer.get(e.to) ?? 0)) {
        layer.set(e.to, next);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const most = Math.max(0, ...layer.values());
  const bands = Array.from({ length: most + 1 }, (_, i) => ({ id: `layer:${i}`, label: label(i) }));
  return {
    nodes: nodes.map((n) => ({ ...n, band: `layer:${layer.get(n.id) ?? 0}` })),
    bands,
    back,
  };
}
