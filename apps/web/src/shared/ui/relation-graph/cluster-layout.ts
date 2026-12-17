/**
 * ② 배치기 — 무리 배치. 위치를 저장하지 않고 분류(무리)와 규칙만으로 놓는다. 같은 자료 = 같은 배치.
 *
 * 차례: 줄 세우기 → 중심 보기 → 허브 접기(중심은 접지 않음) → 상자 수 상한 → 무리 가르기 → 무리 안 덩이 →
 * 덩이 안 층(가장 긴 길) · 긴 선 가상 칸 · 기둥 안 차례(이웃 평균, 앞뒤 네 번) · 선 수만큼 넓어지는 통로 →
 * 선 없는 상자 칸 → 덩이 선반 → 무리 놓기 → 무리를 넘는 선은 성긴 직교 가시 격자에서 장애물을 피해 배선 → 크기.
 *
 * - 같은 층을 여러 줄로 접지 않는다(접힌 줄 사이 선이 아래 상자를 뚫는다)
 * - 배선하지 못한 선은 상자를 뚫고 긋지 않고 `unrouted`로 센다
 * - 허브(참조받는 선 수 ≥ 문턱)에 닿는 선은 그리지 않고 반대 끝 상자의 꼬리표로 남긴다
 * - 난수 · 시계 · 받은 차례에 기대지 않는다 — 모든 차례는 정렬 열쇠 → id
 * - 기록 종류를 모른다. 상자 크기는 쓰는 화면이 넘긴다(없으면 184 × 64)
 */
const collator = new Intl.Collator('en', { numeric: true });
/** 띠 배치의 `compareKey`와 같은 차례(숫자 부분은 수로) — 비교기를 한 번만 만든다(174 상자에서 줄 세우기 30ms → 3ms) */
function compareKey(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

export interface ClusterNode {
  id: string;
  /** 정렬 열쇠(기록 번호) — 모든 차례의 첫 열쇠. 없으면 id */
  key?: string | number;
  label: string;
  /** 무리 열쇠(주제 영역 · 층 · 노드). 없으면 「분류 없음」 무리 */
  group?: string;
  /** 상자 크기 — 쓰는 화면이 줄 · 구획으로 계산해 넘김 */
  w?: number;
  h?: number;
  /** 슈퍼타입 — 같은 무리면 그 뒤 기둥에 놓는다(그리는 선은 아님) */
  super?: string;
  /** 쓰는 화면이 단 꼬리표(예: 영역 밖 부모) — 허브 꼬리표 뒤에 줄마다 하나, 상자 폭 · 높이에 넣는다 */
  tags?: readonly string[];
}

export interface ClusterEdge {
  id: string;
  /** 부모 · 앞 */
  from: string;
  /** 자식 · 뒤 */
  to: string;
  /** 번호 — 선 차례의 첫 열쇠. 없으면 id */
  number?: number;
}

export interface ClusterGroup {
  id: string;
  label: string;
  /** 연 범위인지 — 아니면 이웃 무리(연 범위 상자와 이어진 상자만 놓인다) */
  open?: boolean;
  /** 무리 색(CSS 값 — 분류 색 토큰 변수) — 틀 선 40% · 채움 7% · 이름 글. 없으면 회색 틀 */
  color?: string;
}

export interface ClusterPolicy {
  /** 허브 문턱 — 참조받는 선(부모 쪽) 수, 자기 참조 빼고 */
  hub?: number;
  /** 상자 수 상한 — 넘으면 이웃 무리를 무리마다 하나로 접는다 */
  cap?: number;
  /** 무리를 넘는 선 — 'route'(기본) = 장애물을 피해 잇는다, 'chip' = 잇지 않고 무리 머리 칩 「↔ 이웃 영역 n」으로 센다(전체 보기) */
  across?: 'route' | 'chip';
}

export interface ClusterInput {
  nodes: readonly ClusterNode[];
  edges: readonly ClusterEdge[];
  groups?: readonly ClusterGroup[];
  /** 중심 보기의 중심 — 이웃 1단계만 놓고, 허브여도 선을 그린다 */
  focus?: string | null;
  policy?: ClusterPolicy;
  /** 글 폭 재기(꼬리표 글이 상자에 들게 상자를 넓힌다) — 없으면 글자 수로 어림 */
  measure?: (text: string) => number;
}

export interface ClusterPlacedNode {
  id: string;
  label: string;
  group: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 접은 묶음 상자면 든 상자 id */
  members?: string[];
}

export interface ClusterFrame {
  id: string;
  label: string;
  open: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 틀 안 상자 수(접은 묶음은 하나로) */
  count: number;
  /** 머리 높이 — 칩 줄이 있으면 한 줄 더 */
  head: number;
  /** 무리를 넘는 선 대신 보이는 이웃 무리(선 수 많은 차례) — `across: 'chip'`일 때 */
  links: Array<{ id: string; label: string; count: number }>;
  /** 상한을 넘어 이 무리에서 접은 상자 수 */
  folded: number;
  /** 선 없는 상자 칸의 머리 자리(틀 위에서부터) · 상자 수 — 없으면 없음 */
  loose?: { y: number; count: number };
}

export interface ClusterPlacedEdge {
  id: string;
  from: string;
  to: string;
  points: Array<[number, number]>;
  /** 무리를 넘는 선인지 */
  across: boolean;
}

export interface ClusterTimings {
  prepare: number;
  layers: number;
  place: number;
  route: number;
  total: number;
}

export interface ClusterLayout {
  nodes: ClusterPlacedNode[];
  frames: ClusterFrame[];
  edges: ClusterPlacedEdge[];
  /** 허브로 판정한 상자 */
  hubs: string[];
  /** 상자 id → 꼬리표 줄(가로로 이어 쓴 줄, 둘까지 — 넘치면 끝 줄 「+n」) */
  tags: Record<string, string[]>;
  /** 상자 id → 꼬리표 항목 전부(「↑ 허브」 — 셋을 넘으면 둘 + 「외 n」, 「→ 영역」) — 고르면 펼쳐 보임 */
  tagsAll: Record<string, string[]>;
  /** 꼬리표로 접은 선 */
  tagged: string[];
  /** 무리 머리 칩으로 센 선(무리를 넘는 선 — `across: 'chip'`) */
  chipped: string[];
  /** 배선하지 못한 선 — 그리지 않고 센다 */
  unrouted: string[];
  /** 상한을 넘어 접었는데도 넘음 */
  over: boolean;
  width: number;
  height: number;
  timings: ClusterTimings;
}

export const CLUSTER_NONE = '';
const BOX_W = 184;
const BOX_H = 64;
const ROW_GAP = 12;
const DUMMY_H = 8;
const DUMMY_GAP = 6;
const LANE = 4;
const CHANNEL = 12;
const DUMMY_COL = 24;
const BLOCK_GAP = 28;
const PAD = 16;
const HEAD = 26;
const GUTTER = 40;
const LOOSE_GAP = 28;
const LOOSE_HEAD = 42;
/** 무리 머리 칩 줄 */
const CHIP_ROW = 20;
const PORT = 6;
const INFLATE = 3;
const BEND = 30;
const CROSS = 160;
const HEUR = 3;
const HUB_DEFAULT = 10;
/** 꼬리표 한 줄 높이 · 좌우 여백 */
export const TAG_LINE = 16;
const TAG_PAD = 20;
/** 꼬리표 묶음과 본문 사이 틈(2) + 묶음 위 점선(1) */
export const TAG_GAP = 3;
/** 꼬리표 줄 수 상한 — 넘치는 항목은 끝 줄 「+n」 */
export const TAG_LINES_MAX = 2;
/** 꼬리표 항목 사이 */
const TAG_SEP = '  ';

/**
 * 꼬리표 항목을 폭 안에 가로로 이어 줄로 — 줄 둘까지, 남는 항목은 끝 줄 끝에 「+n」.
 * 한 항목이 폭보다 길면 그 항목 하나로 한 줄(그리는 쪽이 줄임표로 자름)
 */
export function packTags(
  items: readonly string[],
  width: number,
  measure: (text: string) => number,
): string[] {
  const lines: string[] = [];
  let i = 0;
  while (i < items.length && lines.length < TAG_LINES_MAX) {
    let line = items[i]!;
    i++;
    while (i < items.length && measure(line + TAG_SEP + items[i]) <= width) {
      line += TAG_SEP + items[i];
      i++;
    }
    lines.push(line);
  }
  if (i < items.length) {
    // 끝 줄에 「+n」이 들도록 끝 항목을 덜어 냄(적어도 한 항목은 남김)
    let last = lines.pop()!;
    let parts = last.split(TAG_SEP);
    const more = () => `+${items.length - i}`;
    while (parts.length > 1 && measure(last + TAG_SEP + more()) > width) {
      parts = parts.slice(0, -1);
      i--;
      last = parts.join(TAG_SEP);
    }
    lines.push(last + TAG_SEP + more());
  }
  return lines;
}
/** 그림 둘레 여백 — 무리 밖 배선 길(거터 가운데)이 늘 그림 안에 들게. 선을 나중에 그어도 상자가 움직이지 않는다 */
const MARGIN = GUTTER / 2 + 8;

/** 글 폭 어림 — 한글 · 한자는 한 칸, 나머지는 0.6칸(글 크기 12) */
function roughWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += (ch.codePointAt(0) ?? 0) > 0x2e80 ? 12 : 7.2;
  return w;
}

type Key = string | number;
const now = () => globalThis.performance?.now() ?? 0;

interface Prepared {
  id: string;
  key: Key;
  label: string;
  group: string;
  w: number;
  h: number;
  super?: string;
  members?: string[];
}

function byKey(a: { key: Key; id: string }, b: { key: Key; id: string }) {
  return compareKey(a.key, b.key) || compareKey(a.id, b.id);
}

function edgeOrder(a: ClusterEdge, b: ClusterEdge) {
  return compareKey(a.number ?? a.id, b.number ?? b.id) || compareKey(a.id, b.id);
}

function tagText(names: string[]): string[] {
  const sorted = [...names].sort(compareKey);
  return sorted.length > 3
    ? [`↑ ${sorted[0]} · ${sorted[1]} 외 ${sorted.length - 2}`]
    : sorted.map((n) => `↑ ${n}`);
}

/** 덩이 하나의 층 배치 결과(덩이 왼쪽 위 기준) */
interface Block {
  pos: Map<string, [number, number]>;
  w: number;
  h: number;
  paths: Map<string, Array<[number, number]>>;
}

/** 덩이 — 층(가장 긴 길) · 가상 칸 · 기둥 안 차례 · 세로 자리 · 통로 */
function layered(ids: string[], edges: ClusterEdge[], box: Map<string, Prepared>): Block {
  const rank = new Map(ids.map((id, i) => [id, i]));
  const parents = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of edges) parents.get(e.to)!.push(e.from);
  const level = new Map<string, number>();
  const onStack = new Set<string>();
  const levelOf = (id: string): number => {
    const known = level.get(id);
    if (known !== undefined) return known;
    if (onStack.has(id)) return 0; // 순환은 깊이 우선으로 끊는다
    onStack.add(id);
    let m = 0;
    for (const p of [...parents.get(id)!].sort((a, b) => rank.get(a)! - rank.get(b)!))
      m = Math.max(m, levelOf(p) + 1);
    onStack.delete(id);
    level.set(id, m);
    return m;
  };
  for (const id of ids) levelOf(id);
  const usedLevels = [...new Set(level.values())].sort((a, b) => a - b);
  const remap = new Map(usedLevels.map((v, i) => [v, i]));
  for (const [id, v] of level) level.set(id, remap.get(v)!);
  const ncol = usedLevels.length;

  // 선분 — 왼 → 오 사슬. 사이 기둥마다 가상 칸
  type Cell = string; // 상자 id 또는 「~선 id~기둥」
  const col = new Map<Cell, number>(level);
  const sortKey = new Map<Cell, [Key, string]>(ids.map((id) => [id, [box.get(id)!.key, id]]));
  const left = new Map<Cell, Cell[]>();
  const right = new Map<Cell, Cell[]>();
  const link = (u: Cell, v: Cell) => {
    right.set(u, [...(right.get(u) ?? []), v]);
    left.set(v, [...(left.get(v) ?? []), u]);
  };
  const chains = new Map<string, { cells: Cell[]; back: boolean }>();
  const same: ClusterEdge[] = [];
  for (const e of edges) {
    const la = level.get(e.from)!;
    const lb = level.get(e.to)!;
    if (la === lb) {
      same.push(e);
      continue;
    }
    const [s, t] = la < lb ? [e.from, e.to] : [e.to, e.from];
    const cells: Cell[] = [s];
    for (let c = level.get(s)! + 1; c < level.get(t)!; c++) {
      const d = `~${e.id}~${c}`;
      col.set(d, c);
      sortKey.set(d, [`${String(box.get(e.from)!.key)}~`, e.id]);
      cells.push(d);
    }
    cells.push(t);
    chains.set(e.id, { cells, back: la > lb });
    for (let k = 1; k < cells.length; k++) link(cells[k - 1], cells[k]);
  }
  const cols: Cell[][] = Array.from({ length: ncol }, () => []);
  for (const [cell, c] of col) cols[c].push(cell);
  const cmpCell = (a: Cell, b: Cell) => {
    const [ka, ia] = sortKey.get(a)!;
    const [kb, ib] = sortKey.get(b)!;
    return compareKey(ka, kb) || compareKey(ia, ib);
  };
  for (const c of cols) c.sort(cmpCell);
  const row = new Map<Cell, number>();
  const setRows = (c: Cell[]) => c.forEach((cell, r) => row.set(cell, r));
  cols.forEach(setRows);
  const mean = (list: Cell[] | undefined, self: Cell) =>
    list?.length ? list.reduce((s, u) => s + row.get(u)!, 0) / list.length : row.get(self)!;
  for (let pass = 0; pass < 4; pass++) {
    for (let c = 1; c < ncol; c++) {
      const score = new Map(cols[c].map((n) => [n, mean(left.get(n), n)]));
      cols[c].sort((a, b) => score.get(a)! - score.get(b)! || cmpCell(a, b));
      setRows(cols[c]);
    }
    for (let c = ncol - 2; c >= 0; c--) {
      const score = new Map(cols[c].map((n) => [n, mean(right.get(n), n)]));
      cols[c].sort((a, b) => score.get(a)! - score.get(b)! || cmpCell(a, b));
      setRows(cols[c]);
    }
  }
  const isBox = (cell: Cell) => box.has(cell) && !cell.startsWith('~');
  const height = (cell: Cell) => (isBox(cell) ? box.get(cell)!.h : DUMMY_H);
  const y = new Map<Cell, number>();
  for (let c = 0; c < ncol; c++) {
    let cur = 0;
    for (const cell of cols[c]) {
      const ls = left.get(cell);
      const want = ls?.length
        ? ls.reduce((s, u) => s + y.get(u)! + height(u) / 2, 0) / ls.length - height(cell) / 2
        : cur;
      const at = Math.max(cur, Math.round(want));
      y.set(cell, at);
      cur = at + height(cell) + (isBox(cell) ? ROW_GAP : DUMMY_GAP);
    }
  }
  const colW = cols.map((c) =>
    Math.max(DUMMY_COL, ...c.filter(isBox).map((cell) => box.get(cell)!.w)),
  );
  // 통로 c(기둥 c와 c+1 사이)를 지나는 선분 — 지나는 수만큼 넓어진다
  const hops = new Map<number, string[]>();
  const hop = (c: number, k: string) => hops.set(c, [...(hops.get(c) ?? []), k]);
  for (const [eid, { cells }] of chains)
    for (let k = 0; k + 1 < cells.length; k++) hop(col.get(cells[k])!, `${eid}|${k}`);
  for (const e of same) hop(level.get(e.from)!, `${e.id}|same`);
  const lane = new Map<string, number>();
  for (const list of hops.values()) list.forEach((k, j) => lane.set(k, j));
  const channel = (c: number) => CHANNEL + LANE * (hops.get(c)?.length ?? 0);
  const colX: number[] = [0];
  for (let c = 1; c < ncol; c++) colX[c] = colX[c - 1] + colW[c - 1] + channel(c - 1);
  const pos = new Map<string, [number, number]>();
  for (const id of ids) pos.set(id, [colX[level.get(id)!], y.get(id)!]);
  const lastSame = same.some((e) => level.get(e.from) === ncol - 1);
  const w = colX[ncol - 1] + colW[ncol - 1] + (lastSame ? channel(ncol - 1) : 0);
  const h = Math.max(0, ...[...col.keys()].map((cell) => y.get(cell)! + height(cell)));
  const mid = (cell: Cell) => y.get(cell)! + height(cell) / 2;
  const paths = new Map<string, Array<[number, number]>>();
  for (const [eid, { cells, back }] of chains) {
    const s = cells[0];
    const pts: Array<[number, number]> = [[colX[col.get(s)!] + box.get(s)!.w, mid(s)]];
    for (let k = 0; k + 1 < cells.length; k++) {
      const u = cells[k];
      const v = cells[k + 1];
      const c = col.get(u)!;
      const lx = colX[c] + colW[c] + 8 + LANE * lane.get(`${eid}|${k}`)!;
      pts.push([lx, mid(u)], [lx, mid(v)]);
      if (isBox(v)) pts.push([colX[c + 1], mid(v)]);
      else pts.push([colX[c + 1] + colW[c + 1], mid(v)]);
    }
    const clean = simplify(pts);
    paths.set(eid, back ? clean.reverse() : clean);
  }
  for (const e of same) {
    const c = level.get(e.from)!;
    const lx = colX[c] + colW[c] + 8 + LANE * lane.get(`${e.id}|same`)!;
    paths.set(e.id, [
      [colX[c] + box.get(e.from)!.w, mid(e.from)],
      [lx, mid(e.from)],
      [lx, mid(e.to)],
      [colX[c] + box.get(e.to)!.w, mid(e.to)],
    ]);
  }
  return { pos, w, h, paths };
}

/** 같은 직선 위 점을 줄인다 */
function simplify(pts: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const p of pts) {
    const n = out.length;
    if (n && out[n - 1][0] === p[0] && out[n - 1][1] === p[1]) continue;
    if (
      n >= 2 &&
      ((out[n - 2][0] === out[n - 1][0] && out[n - 1][0] === p[0]) ||
        (out[n - 2][1] === out[n - 1][1] && out[n - 1][1] === p[1]))
    )
      out[n - 1] = p;
    else out.push(p);
  }
  return out;
}

interface Inner {
  pos: Map<string, [number, number]>;
  w: number;
  h: number;
  paths: Map<string, Array<[number, number]>>;
  /** 선 없는 상자 칸 머리의 자리(본문 위에서부터) · 수 */
  loose?: { y: number; count: number };
}

/** 무리 안 — 덩이로 가르고 덩이마다 층 배치, 덩이를 선반에 채우고 선 없는 상자는 아래 칸에 */
function inner(ids: string[], edges: ClusterEdge[], box: Map<string, Prepared>): Inner {
  const inside = new Set(ids);
  const own = edges.filter((e) => inside.has(e.from) && inside.has(e.to) && e.from !== e.to);
  // 슈퍼타입 — 같은 무리면 차례를 잡는 보이지 않는 선(그리지 않음)
  const layoutEdges = [...own];
  for (const id of ids) {
    const sup = box.get(id)!.super;
    if (sup && inside.has(sup) && sup !== id)
      layoutEdges.push({ id: `super:${id}`, from: sup, to: id });
  }
  const adj = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  for (const e of layoutEdges) {
    adj.get(e.from)!.add(e.to);
    adj.get(e.to)!.add(e.from);
  }
  const rank = new Map(ids.map((id, i) => [id, i]));
  const seen = new Set<string>();
  const comps: string[][] = [];
  for (const id of ids) {
    if (seen.has(id) || !adj.get(id)!.size) continue;
    const stack = [id];
    const comp: string[] = [];
    seen.add(id);
    while (stack.length) {
      const v = stack.pop()!;
      comp.push(v);
      for (const u of [...adj.get(v)!].sort((a, b) => rank.get(a)! - rank.get(b)!))
        if (!seen.has(u)) {
          seen.add(u);
          stack.push(u);
        }
    }
    comps.push(comp.sort((a, b) => rank.get(a)! - rank.get(b)!));
  }
  comps.sort((a, b) => b.length - a.length || rank.get(a[0])! - rank.get(b[0])!);
  const blocks = comps.map((c) => {
    const set = new Set(c);
    const block = layered(
      c,
      layoutEdges.filter((e) => set.has(e.from)),
      box,
    );
    for (const id of [...block.paths.keys()]) if (id.startsWith('super:')) block.paths.delete(id);
    return block;
  });
  const area = ids.reduce((s, id) => s + (box.get(id)!.w + 24) * (box.get(id)!.h + ROW_GAP), 0);
  const target = Math.max(0, ...blocks.map((b) => b.w), Math.sqrt(area * 1.8));
  const pos = new Map<string, [number, number]>();
  const paths = new Map<string, Array<[number, number]>>();
  let x = 0;
  let y = 0;
  let rowH = 0;
  let w = 0;
  for (const b of blocks) {
    if (x > 0 && x + b.w > target) {
      x = 0;
      y += rowH + BLOCK_GAP;
      rowH = 0;
    }
    for (const [id, [px, py]] of b.pos) pos.set(id, [x + px, y + py]);
    for (const [id, pts] of b.paths)
      paths.set(
        id,
        pts.map(([px, py]) => [x + px, y + py]),
      );
    w = Math.max(w, x + b.w);
    x += b.w + BLOCK_GAP;
    rowH = Math.max(rowH, b.h);
  }
  let h = blocks.length ? y + rowH : 0;
  const loose = ids.filter((id) => !adj.get(id)!.size);
  if (loose.length) {
    const cellW = Math.max(...loose.map((id) => box.get(id)!.w));
    const fit = Math.floor(Math.max(w, 3 * cellW) / (cellW + LOOSE_GAP));
    const n = Math.max(
      1,
      Math.min(loose.length, Math.max(fit, Math.ceil(Math.sqrt(loose.length)))),
    );
    const looseAt = h ? h + 12 : 0;
    let yy = h ? h + LOOSE_HEAD : 18;
    for (let k = 0; k < loose.length; k += n) {
      const line = loose.slice(k, k + n);
      line.forEach((id, j) => pos.set(id, [j * (cellW + LOOSE_GAP), yy]));
      yy += Math.max(...line.map((id) => box.get(id)!.h)) + 20;
    }
    w = Math.max(w, n * (cellW + LOOSE_GAP) - LOOSE_GAP);
    h = yy - 20;
    return { pos, w, h, paths, loose: { y: looseAt, count: loose.length } };
  }
  return { pos, w, h, paths };
}

/** 이웃 무리 — 이어진 상자의 높이 차례로 한 기둥 */
function column(ids: string[], box: Map<string, Prepared>, height: Map<string, number>): Inner {
  const sorted = [...ids].sort(
    (a, b) => (height.get(a) ?? 0) - (height.get(b) ?? 0) || byKey(box.get(a)!, box.get(b)!),
  );
  const pos = new Map<string, [number, number]>();
  let y = 0;
  let w = 0;
  for (const id of sorted) {
    pos.set(id, [0, y]);
    y += box.get(id)!.h + ROW_GAP;
    w = Math.max(w, box.get(id)!.w);
  }
  return { pos, w, h: Math.max(0, y - ROW_GAP), paths: new Map() };
}

/** 무리 놓기 — 이음이 많은 무리부터 선반 채우기(목표 비율 16:10) */
function pack(
  sizes: Map<string, [number, number]>,
  links: Map<string, number>,
  names: string[],
): Map<string, [number, number]> {
  const linkOf = (a: string, b: string) => links.get(a < b ? `${a}\n${b}` : `${b}\n${a}`) ?? 0;
  const total = (c: string) => names.reduce((s, o) => s + (o === c ? 0 : linkOf(c, o)), 0);
  const first = [...names].sort((a, b) => total(b) - total(a) || compareKey(a, b));
  const order = first.length ? [first[0]] : [];
  const rest = new Set(first.slice(1));
  while (rest.size) {
    let best = '';
    let bestScore = -1;
    for (const c of first) {
      if (!rest.has(c)) continue;
      const score = order.reduce((s, o) => s + linkOf(c, o), 0);
      if (score > bestScore) {
        best = c;
        bestScore = score;
      }
    }
    order.push(best);
    rest.delete(best);
  }
  const area = [...sizes.values()].reduce((s, [w, h]) => s + (w + GUTTER) * (h + GUTTER), 0);
  const target = Math.max(0, ...[...sizes.values()].map(([w]) => w), Math.sqrt(area * 1.6));
  const at = new Map<string, [number, number]>();
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const c of order) {
    const [w, h] = sizes.get(c)!;
    if (x > 0 && x + w > target) {
      x = 0;
      y += rowH + GUTTER;
      rowH = 0;
    }
    at.set(c, [x, y]);
    x += w + GUTTER;
    rowH = Math.max(rowH, h);
  }
  return at;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 무리를 넘는 선 — 상자 가장자리 · 거터 가운데 선만 쓰는 성긴 직교 가시 격자에서 장애물 피하기 */
function router(boxes: Map<string, Rect>, frames: Map<string, Rect>, groupOf: Map<string, string>) {
  const xsSet = new Set<number>();
  const ysSet = new Set<number>();
  for (const b of boxes.values()) {
    xsSet.add(Math.round(b.x - PORT));
    xsSet.add(Math.round(b.x + b.w + PORT));
    ysSet.add(Math.round(b.y - ROW_GAP / 2));
    ysSet.add(Math.round(b.y + b.h + ROW_GAP / 2));
    ysSet.add(Math.round(b.y + b.h / 2));
  }
  for (const f of frames.values()) {
    xsSet.add(Math.round(f.x - GUTTER / 2));
    xsSet.add(Math.round(f.x + f.w + GUTTER / 2));
    ysSet.add(Math.round(f.y - GUTTER / 2));
    ysSet.add(Math.round(f.y + f.h + GUTTER / 2));
  }
  const xs = [...xsSet].sort((a, b) => a - b);
  const ys = [...ysSet].sort((a, b) => a - b);
  const NX = xs.length;
  const NY = ys.length;
  const blocked = new Uint8Array(NX * NY);
  const hBlocked = new Uint8Array(NX * NY); // (xi, yi) → (xi + 1, yi)
  const vBlocked = new Uint8Array(NX * NY); // (xi, yi) → (xi, yi + 1)
  const foreignH = new Uint8Array(NX * NY);
  const foreignV = new Uint8Array(NX * NY);
  const lower = (arr: number[], v: number) => {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (arr[m] < v) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const rects = [...boxes.values()].map((b) => ({
    x0: b.x - INFLATE,
    x1: b.x + b.w + INFLATE,
    y0: b.y - INFLATE,
    y1: b.y + b.h + INFLATE,
  }));
  for (const r of rects) {
    // 점 · 가로 선분(가운데가 상자 안) · 세로 선분
    const xa = lower(xs, r.x0);
    const ya = lower(ys, r.y0);
    for (let yi = ya; yi < NY && ys[yi] < r.y1; yi++) {
      if (ys[yi] <= r.y0) continue;
      for (let xi = Math.max(0, xa - 1); xi < NX && xs[xi] < r.x1; xi++) {
        if (xs[xi] > r.x0) blocked[yi * NX + xi] = 1;
        if (xi + 1 < NX) {
          const m = (xs[xi] + xs[xi + 1]) / 2;
          if (m > r.x0 && m < r.x1) hBlocked[yi * NX + xi] = 1;
        }
      }
    }
    for (let xi = xa; xi < NX && xs[xi] < r.x1; xi++) {
      if (xs[xi] <= r.x0) continue;
      for (let yi = Math.max(0, ya - 1); yi < NY && ys[yi] < r.y1; yi++) {
        if (yi + 1 < NY) {
          const m = (ys[yi] + ys[yi + 1]) / 2;
          if (m > r.y0 && m < r.y1) vBlocked[yi * NX + xi] = 1;
        }
      }
    }
  }
  const frameList = [...frames.entries()];
  const frameIndex = new Map(frameList.map(([id], i) => [id, i + 1]));
  // 선분 가운데가 든 무리 틀(없으면 0) — 남의 무리 틀 안은 값을 올린다
  const inFrame = (px: number, py: number) => {
    for (const [id, f] of frameList)
      if (px > f.x && px < f.x + f.w && py > f.y && py < f.y + f.h) return frameIndex.get(id)!;
    return 0;
  };
  for (const [id, f] of frameList) {
    const k = frameIndex.get(id)!;
    for (let yi = lower(ys, f.y); yi < NY && ys[yi] <= f.y + f.h; yi++)
      for (let xi = Math.max(0, lower(xs, f.x) - 1); xi < NX && xs[xi] <= f.x + f.w; xi++) {
        if (xi + 1 < NX && inFrame((xs[xi] + xs[xi + 1]) / 2, ys[yi]) === k)
          foreignH[yi * NX + xi] = k;
        if (yi + 1 < NY && inFrame(xs[xi], (ys[yi] + ys[yi + 1]) / 2) === k)
          foreignV[yi * NX + xi] = k;
      }
  }
  const dist = new Float64Array(NX * NY * 2);
  const prev = new Int32Array(NX * NY * 2);
  const seenAt = new Uint32Array(NX * NY * 2);
  let stamp = 0;
  // 점을 지나는 앞선 선 — 가로로 지나면 1, 세로로 지나면 2(직각으로 밟으면 엇갈림이 된다)
  const through = new Uint8Array(NX * NY);
  const useH = new Uint16Array(NX * NY);
  const useV = new Uint16Array(NX * NY);
  const xIndex = new Map(xs.map((v, i) => [v, i]));
  const yIndex = new Map(ys.map((v, i) => [v, i]));

  /** 상자의 옆 문(오른쪽 · 왼쪽) — 상자 변의 점과 격자 점 */
  const port = (id: string, rightSide: boolean) => {
    const b = boxes.get(id)!;
    const xi = xIndex.get(Math.round(rightSide ? b.x + b.w + PORT : b.x - PORT));
    const yi = yIndex.get(Math.round(b.y + b.h / 2));
    if (xi === undefined || yi === undefined || blocked[yi * NX + xi]) return null;
    return {
      side: [rightSide ? b.x + b.w : b.x, Math.round(b.y + b.h / 2)] as [number, number],
      xi,
      yi,
    };
  };

  // 찾기 더미 — 값(f)과 상태를 나란한 배열에(같은 값이면 상태 번호가 작은 것 먼저 — 결과가 받은 차례에 기대지 않게)
  let heapF = new Float64Array(1024);
  let heapS = new Int32Array(1024);
  let size = 0;
  const before = (i: number, j: number) =>
    heapF[i] < heapF[j] || (heapF[i] === heapF[j] && heapS[i] < heapS[j]);
  const swap = (i: number, j: number) => {
    const f = heapF[i];
    heapF[i] = heapF[j];
    heapF[j] = f;
    const t = heapS[i];
    heapS[i] = heapS[j];
    heapS[j] = t;
  };
  const push = (f: number, st: number) => {
    if (size === heapF.length) {
      const nf = new Float64Array(size * 2);
      nf.set(heapF);
      heapF = nf;
      const ns = new Int32Array(size * 2);
      ns.set(heapS);
      heapS = ns;
    }
    let i = size++;
    heapF[i] = f;
    heapS[i] = st;
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (!before(i, q)) break;
      swap(i, q);
      i = q;
    }
  };
  const popInto = (): number => {
    const st = heapS[0];
    popF = heapF[0];
    size--;
    if (size > 0) {
      heapF[0] = heapF[size];
      heapS[0] = heapS[size];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < size && before(l, m)) m = l;
        if (r < size && before(r, m)) m = r;
        if (m === i) break;
        swap(m, i);
        i = m;
      }
    }
    return st;
  };
  let popF = 0;

  const search = (
    s: { xi: number; yi: number },
    g: { xi: number; yi: number },
    ownA: number,
    ownB: number,
    win: [number, number, number, number],
  ): number[] | null => {
    const [wx0, wx1, wy0, wy1] = win;
    // 상태 = 점 × 마지막 방향(0 가로 · 1 세로)
    stamp++;
    size = 0;
    const gx = xs[g.xi];
    const gy = ys[g.yi];
    const goal = g.yi * NX + g.xi;
    const start = (s.yi * NX + s.xi) * 2; // 문에서 가로로 나간다
    seenAt[start] = stamp;
    dist[start] = 0;
    prev[start] = -1;
    push(HEUR * (Math.abs(xs[s.xi] - gx) + Math.abs(ys[s.yi] - gy)), start);
    let budget = 400_000;
    while (size > 0 && budget-- > 0) {
      const st = popInto();
      const p = st >> 1;
      const dir = st & 1;
      const xi = p % NX;
      const yi = (p - xi) / NX;
      const d = dist[st];
      if (d < popF - HEUR * (Math.abs(xs[xi] - gx) + Math.abs(ys[yi] - gy)) - 1e-6) continue;
      if (p === goal && dir === 0) {
        const path: number[] = [];
        for (let k = st; k >= 0; k = prev[k]) path.push(k >> 1);
        return path.reverse();
      }
      for (let k = 0; k < 4; k++) {
        let q: number;
        let seg: number;
        let horiz: boolean;
        if (k === 0) {
          if (xi + 1 > wx1 || hBlocked[p]) continue;
          q = p + 1;
          seg = p;
          horiz = true;
        } else if (k === 1) {
          if (xi <= wx0 || hBlocked[p - 1]) continue;
          q = p - 1;
          seg = p - 1;
          horiz = true;
        } else if (k === 2) {
          if (yi + 1 > wy1 || vBlocked[p]) continue;
          q = p + NX;
          seg = p;
          horiz = false;
        } else {
          if (yi <= wy0 || vBlocked[p - NX]) continue;
          q = p - NX;
          seg = p - NX;
          horiz = false;
        }
        if (blocked[q] && q !== goal) continue;
        const qx = q % NX;
        const qy = (q - qx) / NX;
        const len = horiz ? Math.abs(xs[qx] - xs[xi]) : Math.abs(ys[qy] - ys[yi]);
        const fr = horiz ? foreignH[seg] : foreignV[seg];
        const foreign = fr && fr !== ownA && fr !== ownB ? len : 0;
        const used = (horiz ? useH[seg] : useV[seg]) * 12;
        const ndir = horiz ? 0 : 1;
        const cross = through[q] & (horiz ? 2 : 1) ? CROSS : 0;
        const nd = d + len + foreign + used + cross + (ndir !== dir ? BEND : 0);
        const ns = q * 2 + ndir;
        if (seenAt[ns] !== stamp || nd < dist[ns]) {
          seenAt[ns] = stamp;
          dist[ns] = nd;
          prev[ns] = st;
          push(nd + HEUR * (Math.abs(xs[qx] - gx) + Math.abs(ys[qy] - gy)), ns);
        }
      }
    }
    return null;
  };

  return (from: string, to: string): Array<[number, number]> | null => {
    const a = boxes.get(from)!;
    const b = boxes.get(to)!;
    const ownA = frameIndex.get(groupOf.get(from)!) ?? 0;
    const ownB = frameIndex.get(groupOf.get(to)!) ?? 0;
    const towardRight = b.x + b.w / 2 >= a.x + a.w / 2;
    const tries: Array<[boolean, boolean]> = [
      [towardRight, !towardRight],
      [towardRight, towardRight],
      [!towardRight, !towardRight],
      [!towardRight, towardRight],
    ];
    for (const [sr, tr] of tries) {
      const ps = port(from, sr);
      const pt = port(to, tr);
      if (!ps || !pt) continue;
      // 먼저 두 끝을 둘러싼 창(거터 넷만큼 넓힘) 안에서 찾고, 못 찾으면 그림 전체에서 — 큰 그림에서 찾기가 그림 전체로 번지지 않게
      const m = 4 * GUTTER;
      const window: [number, number, number, number] = [
        Math.max(0, lower(xs, Math.min(a.x, b.x) - m) - 1),
        Math.min(NX - 1, lower(xs, Math.max(a.x + a.w, b.x + b.w) + m)),
        Math.max(0, lower(ys, Math.min(a.y, b.y) - m) - 1),
        Math.min(NY - 1, lower(ys, Math.max(a.y + a.h, b.y + b.h) + m)),
      ];
      const cells =
        search(ps, pt, ownA, ownB, window) ?? search(ps, pt, ownA, ownB, [0, NX - 1, 0, NY - 1]);
      if (!cells) continue;
      for (let k = 1; k < cells.length; k++) {
        const u = cells[k - 1];
        const v = cells[k];
        const lo = Math.min(u, v);
        const horiz = Math.abs(u - v) === 1;
        if (horiz) useH[lo]++;
        else useV[lo]++;
        through[u] |= horiz ? 1 : 2;
        through[v] |= horiz ? 1 : 2;
      }
      const pts: Array<[number, number]> = [
        ps.side,
        ...cells.map((c): [number, number] => [xs[c % NX], ys[Math.floor(c / NX)]]),
        pt.side,
      ];
      return simplify(pts);
    }
    return null;
  };
}

/**
 * 나눠 그리기 — 상자 · 틀 · 무리 안 선을 먼저 놓고(`current()`), 무리를 넘는 선은 `step`마다 정해진 시간만큼 잇는다.
 * 선을 이어도 상자 자리는 바뀌지 않는다. 다 이으면 `clusterLayout`과 같은 결과
 */
export interface ClusterRun {
  /** 지금까지의 결과 */
  current(): ClusterLayout;
  /** 남은 선을 잇는다 — `budget`ms를 넘으면 멈춤. 다 이었으면 true */
  step(budget?: number): boolean;
  /** 이을 선 수 · 이은 수 */
  readonly total: number;
  readonly done: number;
}

export function clusterLayout(input: ClusterInput): ClusterLayout {
  const run = startClusterLayout(input);
  while (!run.step(Number.POSITIVE_INFINITY));
  return run.current();
}

export function startClusterLayout(input: ClusterInput): ClusterRun {
  const t0 = now();
  const hubLimit = input.policy?.hub ?? HUB_DEFAULT;
  const givenGroups = new Map((input.groups ?? []).map((g) => [g.id, g]));
  const allOpen = !input.groups?.some((g) => g.open !== undefined) || !!input.focus;
  const nodes: Prepared[] = input.nodes
    .map((n) => ({
      id: n.id,
      key: n.key ?? n.id,
      label: n.label,
      group: n.group ?? CLUSTER_NONE,
      w: Math.round(n.w ?? BOX_W),
      h: Math.round(n.h ?? BOX_H),
      super: n.super,
    }))
    .sort(byKey);
  const box = new Map(nodes.map((n) => [n.id, n]));
  const allEdges = input.edges.filter((e) => box.has(e.from) && box.has(e.to)).sort(edgeOrder);
  let edges = allEdges;

  // 중심 보기 — 중심과 바로 이어진 상자만
  const focus = input.focus && box.has(input.focus) ? input.focus : null;
  let shownIds = nodes.map((n) => n.id);
  if (focus) {
    const keep = new Set([focus]);
    for (const e of edges) {
      if (e.from === focus) keep.add(e.to);
      if (e.to === focus) keep.add(e.from);
    }
    shownIds = shownIds.filter((id) => keep.has(id));
    edges = edges.filter((e) => keep.has(e.from) && keep.has(e.to));
  }

  // 허브 — 참조받는 선(부모 쪽) 수 ≥ 문턱, 자기 참조는 세지 않음. 모델 전체에서 센다(중심 보기에서도 같은 허브). 중심은 접지 않음
  const refCount = new Map<string, number>();
  for (const e of allEdges)
    if (e.from !== e.to) refCount.set(e.from, (refCount.get(e.from) ?? 0) + 1);
  const hubs = new Set(
    [...refCount]
      .filter(([id, n]) => hubLimit > 0 && n >= hubLimit && id !== focus)
      .map(([id]) => id),
  );
  const tagNames = new Map<string, string[]>();
  const tagged: string[] = [];
  const kept: ClusterEdge[] = [];
  for (const e of edges) {
    const hub = hubs.has(e.from) ? e.from : hubs.has(e.to) ? e.to : null;
    if (hub && e.from !== e.to) {
      const other = hub === e.from ? e.to : e.from;
      const list = tagNames.get(other) ?? [];
      const name = box.get(hub)!.label;
      if (!list.includes(name)) list.push(name);
      tagNames.set(other, list);
      tagged.push(e.id);
    } else kept.push(e);
  }

  // 연 범위 — 연 무리의 상자와 그 상자에 닿는 선의 반대 끝
  const openGroup = (g: string) => allOpen || givenGroups.get(g)?.open === true;
  const inside = new Set(shownIds.filter((id) => openGroup(box.get(id)!.group)));
  const drawn = kept.filter((e) => inside.has(e.from) || inside.has(e.to));
  const shown = new Set(inside);
  for (const e of drawn) {
    shown.add(e.from);
    shown.add(e.to);
  }

  // 상한 — 넘으면 이웃 무리를 무리마다 상자 하나로 접는다
  const cap = input.policy?.cap;
  const foldOf = new Map<string, string>();
  let over = false;
  if (cap !== undefined && shown.size > cap) {
    let count = shown.size;
    const outsideGroups = [
      ...new Set([...shown].filter((id) => !inside.has(id)).map((id) => box.get(id)!.group)),
    ].sort(compareKey);
    for (const g of outsideGroups) {
      if (count <= cap) break;
      const members = [...shown].filter((id) => !inside.has(id) && box.get(id)!.group === g);
      if (members.length < 2) continue;
      const fid = `fold:${g}`;
      const first = members.map((id) => box.get(id)!).sort(byKey)[0];
      box.set(fid, {
        id: fid,
        key: first.key,
        label: `${givenGroups.get(g)?.label ?? g} ${members.length}`,
        group: g,
        w: BOX_W,
        h: BOX_H,
        members: members.sort((a, b) => byKey(box.get(a)!, box.get(b)!)),
      });
      for (const m of members) {
        foldOf.set(m, fid);
        shown.delete(m);
      }
      shown.add(fid);
      count -= members.length - 1;
    }
    over = count > cap;
  }
  const lines: ClusterEdge[] = [];
  const seenLine = new Set<string>();
  for (const e of drawn) {
    const from = foldOf.get(e.from) ?? e.from;
    const to = foldOf.get(e.to) ?? e.to;
    const id = from === e.from && to === e.to ? e.id : `${from}>${to}`;
    if (seenLine.has(id)) continue;
    seenLine.add(id);
    lines.push({ ...e, id, from, to });
  }

  // 전체 보기 — 무리를 넘는 선은 잇지 않고 칩으로 센다
  const chipMode = input.policy?.across === 'chip';
  const chipped: string[] = [];
  const chipCount = new Map<string, Map<string, number>>();
  if (chipMode) {
    const keep: ClusterEdge[] = [];
    for (const e of lines) {
      const a = box.get(e.from)!.group;
      const b = box.get(e.to)!.group;
      if (a === b) {
        keep.push(e);
        continue;
      }
      chipped.push(e.id);
      for (const [g, o] of [
        [a, b],
        [b, a],
      ]) {
        const m = chipCount.get(g) ?? new Map<string, number>();
        m.set(o, (m.get(o) ?? 0) + 1);
        chipCount.set(g, m);
      }
    }
    lines.length = 0;
    lines.push(...keep);
  }
  const lineById = new Map(lines.map((l) => [l.id, l]));
  // 무리 가르기
  const members = new Map<string, string[]>();
  for (const id of [...shown].sort((a, b) => byKey(box.get(a)!, box.get(b)!))) {
    const g = box.get(id)!.group;
    members.set(g, [...(members.get(g) ?? []), id]);
  }
  const groupNames = [...members.keys()].sort(compareKey);
  const openNames = groupNames.filter((g) => members.get(g)!.some((id) => inside.has(id)));
  const nearNames = groupNames.filter((g) => !openNames.includes(g));
  const groupOf = new Map([...shown].map((id) => [id, box.get(id)!.group]));
  const labelOf = (g: string) =>
    givenGroups.get(g)?.label ?? (g === CLUSTER_NONE ? '분류 없음' : g);
  // 꼬리표 — 상자 아래 줄마다 하나. 글이 들게 상자를 넓히고 줄 수만큼 높인다(본문은 쓰는 화면이 넘긴 크기 그대로)
  const measure = input.measure ?? roughWidth;
  const tags: Record<string, string[]> = {};
  const tagsAll: Record<string, string[]> = {};
  const givenTags = new Map(
    input.nodes.filter((n) => n.tags?.length).map((n) => [n.id, [...n.tags!]]),
  );
  const tagIds = [...new Set([...tagNames.keys(), ...givenTags.keys()])].sort(compareKey);
  for (const id of tagIds) {
    if (!shown.has(id)) continue;
    const hubList = tagNames.get(id);
    const text = [...(hubList ? tagText(hubList) : []), ...(givenTags.get(id) ?? [])];
    tagsAll[id] = text;
    const b = box.get(id)!;
    // 상자 폭은 본문이 정한 그대로 — 꼬리표는 그 안에 가로로 이어 쓰고 줄 둘까지(긴 세로 목록으로 상자가 늘지 않게)
    const lines = packTags(text, Math.max(b.w - TAG_PAD, 120), measure);
    tags[id] = lines;
    b.w = Math.max(
      b.w,
      Math.min(Math.ceil(Math.max(...lines.map(measure)) + TAG_PAD), 120 + TAG_PAD),
    );
    // 줄 높이 × 줄 수 + 본문과의 틈 2 + 위 점선 1 — 그리는 쪽의 꼬리표 묶음 높이와 같게
    b.h += TAG_LINE * lines.length + TAG_GAP;
  }
  const tPrepare = now();

  // 무리 안
  const innerOf = new Map<string, Inner>();
  for (const g of openNames) innerOf.set(g, inner(members.get(g)!, lines, box));
  const tLayers = now();

  const foldedIn = new Map<string, number>();
  for (const id of shown) {
    const m = box.get(id)!.members;
    if (m) foldedIn.set(box.get(id)!.group, (foldedIn.get(box.get(id)!.group) ?? 0) + m.length);
  }
  const headOf = (g: string) => HEAD + (chipCount.get(g)?.size || foldedIn.get(g) ? CHIP_ROW : 0);
  const heads = new Map(groupNames.map((g) => [g, headOf(g)]));
  const headFor = (i: Inner) => {
    for (const [g, v] of innerOf) if (v === i) return heads.get(g)!;
    return HEAD;
  };
  const frameSize = (i: Inner): [number, number] => [i.w + 2 * PAD, i.h + 2 * PAD + headFor(i)];
  const at = new Map<string, [number, number]>();
  const links = new Map<string, number>();
  for (const e of lines) {
    const a = groupOf.get(e.from)!;
    const b = groupOf.get(e.to)!;
    if (a === b) continue;
    const k = a < b ? `${a}\n${b}` : `${b}\n${a}`;
    links.set(k, (links.get(k) ?? 0) + 1);
  }
  const openSizes = new Map(openNames.map((g) => [g, frameSize(innerOf.get(g)!)]));
  const openAt = pack(openSizes, links, openNames);
  const absolute = (g: string, origin: [number, number]) => {
    const i = innerOf.get(g)!;
    const out = new Map<string, number>();
    for (const [id, [, y]] of i.pos)
      out.set(id, origin[1] + PAD + heads.get(g)! + y + box.get(id)!.h / 2);
    return out;
  };
  if (nearNames.length) {
    // 이웃 무리 — 부모 쪽은 왼쪽, 자식 쪽만이면 오른쪽. 무리 안은 이어진 상자의 높이 차례
    const centerY = new Map<string, number>();
    for (const g of openNames)
      for (const [id, v] of absolute(g, openAt.get(g)!)) centerY.set(id, v);
    const near = new Map<string, number[]>();
    const parentSide = new Set<string>();
    for (const e of lines) {
      const a = inside.has(e.from) || openNames.includes(groupOf.get(e.from)!);
      const b = inside.has(e.to) || openNames.includes(groupOf.get(e.to)!);
      if (a === b) continue;
      const outer = a ? e.to : e.from;
      const anchor = a ? e.from : e.to;
      near.set(outer, [...(near.get(outer) ?? []), centerY.get(anchor) ?? 0]);
      if (!a) parentSide.add(groupOf.get(outer)!);
    }
    const height = new Map(
      [...near].map(([id, list]) => [id, list.reduce((s, v) => s + v, 0) / list.length]),
    );
    for (const g of nearNames) innerOf.set(g, column(members.get(g)!, box, height));
    const groupHeight = (g: string) => {
      const list = members.get(g)!.map((id) => height.get(id) ?? 0);
      return list.reduce((s, v) => s + v, 0) / list.length;
    };
    const sideOrder = (list: string[]) =>
      list.sort((a, b) => groupHeight(a) - groupHeight(b) || compareKey(a, b));
    const leftGroups = sideOrder(nearNames.filter((g) => parentSide.has(g)));
    const rightGroups = sideOrder(nearNames.filter((g) => !parentSide.has(g)));
    const crossing = lines.filter(
      (e) => groupOf.get(e.from) !== groupOf.get(e.to) && inside.has(e.from) !== inside.has(e.to),
    ).length;
    const gap = GUTTER + Math.floor((LANE * crossing) / 2);
    const leftW = Math.max(0, ...leftGroups.map((g) => frameSize(innerOf.get(g)!)[0]));
    const shiftX = leftGroups.length ? leftW + gap : 0;
    for (const g of openNames) {
      const [x, y] = openAt.get(g)!;
      at.set(g, [x + shiftX, y]);
    }
    const openRight = Math.max(
      0,
      ...openNames.map((g) => at.get(g)![0] + frameSize(innerOf.get(g)!)[0]),
    );
    const stack = (list: string[], xOf: (g: string) => number) => {
      let y = 0;
      for (const g of list) {
        const [, fh] = frameSize(innerOf.get(g)!);
        const want = groupHeight(g) - fh / 2;
        y = Math.max(y, Math.round(want));
        at.set(g, [xOf(g), y]);
        y += fh + GUTTER;
      }
    };
    stack(leftGroups, (g) => leftW - frameSize(innerOf.get(g)!)[0]);
    stack(rightGroups, () => openRight + gap);
  } else for (const g of openNames) at.set(g, openAt.get(g)!);

  const placed: ClusterPlacedNode[] = [];
  const boxes = new Map<string, Rect>();
  const frames: ClusterFrame[] = [];
  const frameRects = new Map<string, Rect>();
  const paths: ClusterPlacedEdge[] = [];
  for (const g of groupNames) {
    const i = innerOf.get(g)!;
    const [ax, ay] = at.get(g)!;
    const ox = ax + MARGIN;
    const oy = ay + MARGIN;
    const [fw, fh] = frameSize(i);
    const label = labelOf(g);
    const head = heads.get(g)!;
    const chips = [...(chipCount.get(g) ?? new Map<string, number>())]
      .sort((a, b) => b[1] - a[1] || compareKey(a[0], b[0]))
      .map(([id, count]) => ({ id, label: labelOf(id), count }));
    frames.push({
      id: g,
      label,
      open: openNames.includes(g),
      x: ox,
      y: oy,
      w: fw,
      h: fh,
      count: i.pos.size,
      head,
      links: chips,
      folded: foldedIn.get(g) ?? 0,
      ...(i.loose ? { loose: { y: PAD + head + i.loose.y, count: i.loose.count } } : {}),
    });
    frameRects.set(g, { x: ox, y: oy, w: fw, h: fh });
    for (const [id, [x, y]] of i.pos) {
      const b = box.get(id)!;
      const rect = { x: ox + PAD + x, y: oy + PAD + head + y, w: b.w, h: b.h };
      boxes.set(id, rect);
      placed.push({
        id,
        label: b.label,
        group: g,
        ...rect,
        ...(b.members ? { members: b.members } : {}),
      });
    }
    for (const [id, pts] of i.paths) {
      const e = lineById.get(id)!;
      paths.push({
        id,
        from: e.from,
        to: e.to,
        across: false,
        points: pts.map(([x, y]) => [ox + PAD + x, oy + PAD + head + y]),
      });
    }
  }
  const tPlace = now();

  // 자기 참조 — 상자 오른쪽 고리
  const unrouted: string[] = [];
  const route = router(boxes, frameRects, groupOf);
  const selfCount = new Map<string, number>();
  const pending: ClusterEdge[] = [];
  const intra = new Set(paths.map((p) => p.id));
  for (const e of lines) {
    if (intra.has(e.id)) continue;
    if (e.from === e.to) {
      const b = boxes.get(e.from)!;
      const k = selfCount.get(e.from) ?? 0;
      selfCount.set(e.from, k + 1);
      const o = 10 + 4 * k;
      paths.push({
        id: e.id,
        from: e.from,
        to: e.to,
        across: false,
        points: [
          [b.x + b.w, b.y + 8],
          [b.x + b.w + o, b.y + 8],
          [b.x + b.w + o, b.y + 26],
          [b.x + b.w, b.y + 26],
        ],
      });
      continue;
    }
    pending.push(e);
  }
  // 무리를 넘는 선 — 짧은 선부터
  const span = (e: ClusterEdge) => {
    const a = boxes.get(e.from)!;
    const b = boxes.get(e.to)!;
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  };
  pending.sort((a, b) => span(a) - span(b) || edgeOrder(a, b));
  let next = 0;
  let routeTime = 0;
  const frameRight = Math.max(0, ...frames.map((f) => f.x + f.w)) + MARGIN;
  const frameBottom = Math.max(0, ...frames.map((f) => f.y + f.h)) + MARGIN;
  const sortedNodes = placed.sort((a, b) => compareKey(a.id, b.id));
  const hubList = [...hubs].sort(compareKey);
  const taggedList = tagged.sort(compareKey);

  const current = (): ClusterLayout => {
    const edges = [...paths].sort((a, b) => compareKey(a.id, b.id));
    let width = frameRight;
    let height = frameBottom;
    for (const p of edges)
      for (const [x, y] of p.points) {
        if (x + 4 > width) width = x + 4;
        if (y + 4 > height) height = y + 4;
      }
    return {
      nodes: sortedNodes,
      frames,
      edges,
      hubs: hubList,
      tags,
      tagsAll,
      tagged: taggedList,
      chipped: [...chipped].sort(compareKey),
      unrouted: [...unrouted].sort(compareKey),
      over,
      width,
      height,
      timings: {
        prepare: tPrepare - t0,
        layers: tLayers - tPrepare,
        place: tPlace - tLayers,
        route: routeTime,
        total: tPlace - t0 + routeTime,
      },
    };
  };

  return {
    current,
    step(budget = 12) {
      const start = now();
      while (next < pending.length) {
        const e = pending[next++];
        const pts = route(e.from, e.to);
        if (!pts) unrouted.push(e.id);
        else paths.push({ id: e.id, from: e.from, to: e.to, across: true, points: pts });
        if (now() - start >= budget) break;
      }
      routeTime += now() - start;
      return next >= pending.length;
    },
    get total() {
      return pending.length;
    },
    get done() {
      return next;
    },
  };
}
