import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

import { cn } from '../../lib/cn';
import {
  layoutGraph,
  neighborhood,
  nextNode,
  type Direction,
  type GraphBand,
  type GraphEdge,
  type GraphLayout,
  type GraphNode,
  type GraphTone,
  type Orientation,
} from './layout';
import {
  startClusterLayout,
  type ClusterFrame,
  type ClusterGroup,
  type ClusterLayout,
  type ClusterPolicy,
} from './cluster-layout';
import { openScale } from './view';

/** 상자 종류마다 바탕 · 테두리 — 디자인 토큰만. 색만으로 가르지 않게 상자에 종류 글을 늘 함께 적는다 */
const TONE: Record<GraphTone, string> = {
  person: 'border-tone-info-border bg-tone-info-bg',
  system: 'border-brand-primary bg-state-selected',
  external: 'border-tone-neutral-border bg-tone-neutral-bg',
  container: 'border-tone-progress-border bg-surface-raised',
  node: 'border-surface-border-strong bg-surface-raised',
  store: 'border-tone-review-border bg-tone-review-bg',
  plain: 'border-surface-border bg-surface-raised',
  fold: 'border-dashed border-surface-border-strong bg-surface-sunken',
};

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2.5;

/**
 * ③ 표기 고리 — 그림 종류의 모듈이 선 끝 표지(`<marker>`)를 짓는다. `id(name)`로 이름을 붙이면 선의 `marks.start · end`가 그 이름을 부른다.
 * 색은 넘겨받은 값(보통 · 강조)을 쓴다. 부품은 기본 화살표만 갖는다
 */
export type GraphNotation = (props: { id: (name: string) => string; color: string }) => ReactNode;

function Arrow({ id, color }: { id: string; color: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="9"
      refY="5"
      markerWidth="10"
      markerHeight="10"
      markerUnits="userSpaceOnUse"
      orient="auto-start-reverse"
    >
      <path d="M0,0 L10,5 L0,10 z" fill={color} />
    </marker>
  );
}

/** 자세함 줄이기의 문턱[가설 — 실측 뒤 고침]: 이 배율 아래면 둘째 줄 · 꼬리표를 빼고, 더 아래면 글을 빼고 상자만(읽어 주는 이름은 그대로) */
export const DETAIL_STEPS = { labelOnly: 0.6, boxOnly: 0.35 } as const;
/** 선 위 짧은 글을 보이는 조건[가설 — 실측 뒤 고침] */
export const SHORT_LABELS = { scale: 0.9, edges: 40 } as const;

/** 무리 배치 — 상자 크기 · 무리 · 정책을 넘기면 띠 배치 대신 무리 배치로 그린다 */
export interface GraphCluster {
  /** 무리(상자의 `band`가 무리 열쇠). `open`이 하나라도 있으면 그 무리만 연 범위 */
  groups?: readonly ClusterGroup[];
  policy?: ClusterPolicy;
  /** 중심 보기의 중심 */
  focus?: string | null;
  /** 상자 크기 — 본문 줄 수로 쓰는 화면이 계산(없으면 184 × 64) */
  size?: (node: GraphNode) => { w: number; h: number };
  /** 무리 머리 칩을 누르면 — 두 무리만 연 보기로 */
  onOpenGroups?: (ids: [string, string]) => void;
}

/** 선 없는 상자 칸의 머리 글 */
export const LOOSE_TITLE = '이 영역 안의 선 없음 — 서브타입 · 영역 밖과만 이어짐';
/** 배선을 틈마다 나눠 하는 시간(ms) — 화면이 멈추지 않게 */
const ROUTE_SLICE = 12;

interface ClusterView {
  layout: GraphLayout;
  frames: ClusterFrame[];
  unrouted: string[];
  total: number;
  done: number;
}

/** 무리 배치를 틈마다 나눠 계산 — 상자 · 틀은 처음 그림부터, 무리를 넘는 선은 이어지는 대로 */
function useClusterView(
  cluster: GraphCluster | undefined,
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): ClusterView | null {
  const run = useMemo(() => {
    if (!cluster) return null;
    const run = startClusterLayout({
      nodes: nodes.map((n) => {
        const size = cluster.size?.(n);
        return {
          id: n.id,
          key: n.key,
          label: n.label,
          group: n.band,
          w: size?.w,
          h: size?.h,
          ...(n.tags?.length ? { tags: n.tags } : {}),
        };
      }),
      edges: edges.map((e) => ({ id: e.id, from: e.from, to: e.to, number: e.number })),
      groups: cluster.groups,
      focus: cluster.focus,
      policy: cluster.policy,
    });
    run.step(ROUTE_SLICE);
    return run;
  }, [cluster, nodes, edges]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!run || run.done >= run.total) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      if (!alive) return;
      const finished = run.step(ROUTE_SLICE);
      setTick((n) => n + 1);
      if (!finished) timer = setTimeout(go, 0);
    };
    timer = setTimeout(go, 0);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [run]);
  return useMemo(() => {
    if (!run) return null;
    void tick;
    return { ...toGraphLayout(run.current(), nodes, edges), total: run.total, done: run.done };
  }, [run, tick, nodes, edges]);
}

/** 무리 배치 결과를 그림 면이 그리는 꼴로 — 상자 · 선은 받은 것의 뜻을 그대로 잇고 자리만 더함 */
function toGraphLayout(
  result: ClusterLayout,
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): Omit<ClusterView, 'total' | 'done'> {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const edgeById = new Map(edges.map((e) => [e.id, e]));
  const placed = result.nodes.map((p) => {
    const given = nodeById.get(p.id);
    const base: GraphNode = given ?? {
      id: p.id,
      label: p.label,
      kind: '접은 묶음',
      band: p.group,
      tone: 'fold',
    };
    const tags = result.tags[p.id];
    const all = result.tagsAll[p.id];
    return {
      ...base,
      ...(tags ? { tags } : {}),
      ...(all && all.length ? { tagsAll: all } : {}),
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
    };
  });
  const placedEdges = result.edges.map((e) => {
    // 접은 묶음으로 합친 선은 번호가 없다(짝 표의 줄이 여럿)
    const base: GraphEdge = edgeById.get(e.id) ?? { id: e.id, from: e.from, to: e.to, number: 0 };
    const mid = Math.max(0, Math.floor((e.points.length - 1) / 2));
    const a = e.points[mid];
    const b = e.points[Math.min(e.points.length - 1, mid + 1)];
    return {
      ...base,
      from: e.from,
      to: e.to,
      points: e.points,
      at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number],
    };
  });
  return {
    layout: {
      nodes: placed,
      bands: [],
      edges: placedEdges,
      width: result.width,
      height: result.height,
    },
    frames: result.frames,
    unrouted: result.unrouted,
  };
}

/** 꺾은선을 그리는 길 — r > 0이면 꺾는 자리를 둥글린다(곡선), 0이면 직각 */
export function pathOf(points: ReadonlyArray<readonly [number, number]>, r: number): string {
  if (!points.length) return '';
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const next = points[i + 1];
    if (!next || r <= 0) {
      d += `L${bx} ${by}`;
      continue;
    }
    const [cx, cy] = next;
    const q = Math.min(
      r,
      (Math.abs(bx - ax) + Math.abs(by - ay)) / 2,
      (Math.abs(cx - bx) + Math.abs(cy - by)) / 2,
    );
    if (q < 1) {
      d += `L${bx} ${by}`;
      continue;
    }
    d +=
      `L${bx - Math.sign(bx - ax) * q} ${by - Math.sign(by - ay) * q}` +
      `Q${bx} ${by} ${bx + Math.sign(cx - bx) * q} ${by + Math.sign(cy - by) * q}`;
  }
  return d;
}

/** 선 번호 알약 폭 — 자릿수에 맞춤 */
const pillWidth = (n: number) => 10 + 7 * String(n).length;
/** 선 위 이름 — 이 글자 수를 넘으면 줄임표 */
export const SHORT_MAX = 12;
const shortText = (text: string) =>
  text.length > SHORT_MAX ? text.slice(0, SHORT_MAX - 1) + '…' : text;
/** 작은 글(11px) 폭 어림 — 한글 한 칸, 나머지 0.6칸 */
const smallWidth = (text: string) => {
  let w = 0;
  for (const ch of text) w += (ch.codePointAt(0) ?? 0) > 0x2e80 ? 11 : 6.6;
  return w;
};
type Rect = { x: number; y: number; w: number; h: number };
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 선 위 이름이 자기 선에서 떨어져도 되는 거리 — 이름 가운데에서 선까지 */
export const NAME_NEAR = 24;
/** 점에서 꺾은선까지 가장 가까운 거리 */
export function distanceToLine(
  p: readonly [number, number],
  points: readonly (readonly [number, number])[],
) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy)));
  }
  return best;
}

/**
 * 선 위 이름을 둘 자리 — 자기 선의 수 알약 바로 오른쪽(안 되면 왼쪽)이고, 이름 가운데가 자기 선에서 24px 안일 때만.
 * 상자 · 다른 알약 · 먼저 둔 이름과 겹쳐도 두지 않는다(세로로 가는 선 옆에 가로 글을 띄우지 않음).
 * 두지 못한 이름은 그 선에 마우스를 올리거나 이웃을 고를 때만 보인다(알약은 늘)
 */
export function placeShortLabels(
  edges: readonly {
    id: string;
    number: number;
    short?: string;
    at: readonly [number, number];
    points?: readonly (readonly [number, number])[];
  }[],
  boxes: readonly Rect[],
): Map<string, Rect & { side: 'right' | 'left' }> {
  const pills: Rect[] = edges
    .filter((e) => e.number)
    .map((e) => ({
      x: e.at[0] - pillWidth(e.number) / 2,
      y: e.at[1] - 8,
      w: pillWidth(e.number),
      h: 16,
    }));
  const taken: Rect[] = [...boxes, ...pills];
  const placed = new Map<string, Rect & { side: 'right' | 'left' }>();
  for (const e of edges) {
    if (!e.short) continue;
    const w = smallWidth(shortText(e.short)) + 4;
    const half = e.number ? pillWidth(e.number) / 2 : 0;
    const right = { x: e.at[0] + half + 3, y: e.at[1] - 7, w, h: 14, side: 'right' as const };
    const left = { x: e.at[0] - half - 3 - w, y: e.at[1] - 7, w, h: 14, side: 'left' as const };
    const onLine = (r: Rect) =>
      !e.points || distanceToLine([r.x + r.w / 2, r.y + r.h / 2], e.points) <= NAME_NEAR;
    const spot = [right, left].find((r) => onLine(r) && !taken.some((t) => overlaps(r, t)));
    if (!spot) continue;
    placed.set(e.id, spot);
    taken.push(spot);
  }
  return placed;
}

/** 작은 지도 크기 상한 */
const MINIMAP_W = 180;
const MINIMAP_H = 120;

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/**
 * 관계 그림 — 띠(층)마다 상자를 놓고 상자 사이를 번호 붙은 선으로 잇는다. 선의 뜻은 짝이 되는 표에서 같은 번호로 읽는다.
 *
 * - 대체 글: 그림 이름과 수(상자 · 선)를 읽어 주고, 그림을 볼 수 없으면 같은 내용의 표 보기를 쓴다(화면이 짝 표를 둔다)
 * - 키보드: Tab으로 그림에 들어와 화살표로 상자 사이를 옮기고 Enter · Space로 고른다(이웃 강조), Esc로 푼다. 고름 · 풂은 상태 알림으로 읽어 준다
 * - 찾기 강조: `highlight`에 든 상자는 테두리를 굵게 한다
 * - 색 · 간격은 디자인 토큰만 쓰고, 종류(아키텍처 · 데이터 · 상세 설계)에 묶이지 않는다
 */
export function RelationGraph({
  title,
  nodes,
  edges,
  bands,
  orientation = 'rows',
  selected,
  onSelect,
  highlight,
  designId,
  boxWidth,
  wrap,
  zoom: zoomValue,
  onZoom,
  openAt,
  minimap,
  lane,
  toolIds,
  layout: givenLayout,
  notation,
  cluster,
  curve,
  emphasis,
  onOpen,
  renderHead,
  renderBody,
}: {
  /** 그림 이름 — 대체 글의 머리 */
  title: string;
  nodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  /** 띠 배치를 쓸 때의 띠 — `layout`을 주면 쓰지 않는다 */
  bands?: readonly GraphBand[];
  orientation?: Orientation;
  selected: string | null;
  /** 고름 — Shift를 누른 채 누르면 `shift`가 참(여럿 고르기는 쓰는 화면이 정함) */
  onSelect: (id: string | null, how?: { shift: boolean }) => void;
  highlight?: ReadonlySet<string>;
  designId?: string;
  boxWidth?: number;
  /** 띠 한 줄의 상자 수 상한(큰 그림 — 띠 안에서 줄을 바꿈) */
  wrap?: number;
  /** 배율(0.25 ~ 2.5) — 주면 쓰는 화면이 쥐고, 없으면 부품이 쥔다(처음 100%) */
  zoom?: number;
  onZoom?: (value: number) => void;
  /** 처음 여는 배율의 아래 한계 — 그림이 칸보다 커도 이 배율 밑으로 맞추지 않는다(예: 1 = 글이 읽히는 100%로 열고 끌어 봄). 없으면 이름이 읽히는 배율 */
  openAt?: number;
  /** 배율 단추의 설계 항목 ID(쓰는 화면의 화면 항목 목록과 잇기) */
  toolIds?: { fit?: string; zin?: string; zout?: string };
  /** 띠 사이 간격(띠 배치) — 없으면 72 */
  lane?: number;
  /** 그림이 칸보다 크면 오른쪽 아래에 작은 지도(지금 보이는 자리 · 누르면 그리로) */
  minimap?: boolean;
  /** 다른 배치기(묶음 격자 · 나무 · 흐름)로 계산한 자리 — 주면 띠 배치를 하지 않는다 */
  layout?: GraphLayout;
  /** ③ 표기 — 선 끝 표지 */
  notation?: GraphNotation;
  /** 무리 배치 — 주면 띠 배치 대신 무리 배치(무리 틀 · 꼬리표 · 배선 못 한 선) */
  cluster?: GraphCluster;
  /** 선 모양 — 참이면 꺾는 자리를 둥글린 곡선, 아니면 직각 */
  curve?: boolean;
  /** 강조 — 이 상자(와 선)만 진하게, 나머지는 흐림(예: 규칙에 걸린 것 · 차이 보기). 선을 주지 않으면 양끝이 든 선 */
  emphasis?: { nodes: ReadonlySet<string>; edges?: ReadonlySet<string> };
  /** 열기 — 상자를 두 번 누르거나 고른 상자에서 Enter */
  onOpen?: (id: string) => void;
  /** 상자 머리 — 주면 기본 머리(이름 · 미정 표지) 대신 쓰는 화면이 그린다(예: 논리 ‖ 물리 좌우) */
  renderHead?: (node: GraphNode) => ReactNode;
  /** 상자 본문 — 머리 아래 칸(줄 · 구획)을 쓰는 화면이 그린다. 본문 안에 단추를 두지 않는다 */
  renderBody?: (node: GraphNode, detail: 'box' | 'label' | 'full') => ReactNode;
}) {
  const clusterView = useClusterView(cluster, nodes, edges);
  const banded = useMemo(
    () =>
      clusterView || givenLayout
        ? null
        : layoutGraph(nodes, edges, bands ?? [], {
            orientation,
            boxWidth,
            wrap,
            ...(lane !== undefined ? { lane } : {}),
          }),
    [clusterView, givenLayout, nodes, edges, bands, orientation, boxWidth, wrap, lane],
  );
  const layout = clusterView?.layout ?? givenLayout ?? banded!;
  const [showUnrouted, setShowUnrouted] = useState(false);
  const unroutedEnds = useMemo(() => {
    const ends = new Set<string>();
    if (!clusterView) return ends;
    const lost = new Set(clusterView.unrouted);
    for (const e of edges)
      if (lost.has(e.id)) {
        ends.add(e.from);
        ends.add(e.to);
      }
    return ends;
  }, [clusterView, edges]);
  const uid = useId().replace(/:/g, '');
  const markerId = (name: string, on: boolean) => `rg-${uid}-${name}${on ? '-on' : ''}`;
  const markerUrl = (name: string | null | undefined, on: boolean) =>
    name ? `url(#${markerId(name, on)})` : undefined;
  const [focus, setFocus] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const boxes = useRef(new Map<string, HTMLButtonElement>());
  const frame = useRef<HTMLDivElement>(null);
  const [ownScale, setOwnScale] = useState(1);
  /** 끌어 옮기기 — 상자가 아닌 바탕을 누른 채 끌면 그림 칸이 따라 굴러간다 */
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    const el = frame.current;
    if (!el) return;
    drag.current = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    const el = frame.current;
    if (!start || !el) return;
    el.scrollLeft = start.left - (event.clientX - start.x);
    el.scrollTop = start.top - (event.clientY - start.y);
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const scale = zoomValue ?? ownScale;
  /** 사람이 배율을 바꿨나(같은 그림 안에서) — 바꿨으면 칸 폭이 바뀌어도 다시 맞추지 않는다 */
  const touched = useRef(false);
  /** 지금 칸에서 전체가 드는 배율 · 열 때 잘린 것이 있었나 */
  const [fitted, setFitted] = useState<{ fit: number; cut: boolean }>({ fit: 1, cut: false });
  const setScale = (value: number) => {
    setOwnScale(value);
    onZoom?.(value);
  };
  const zoom = (next: number) => {
    touched.current = true;
    const value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next * 100) / 100));
    setScale(value);
    setSaid(`배율 ${Math.round(value * 100)}%`);
  };
  /** 칸의 크기 — 높이는 칸의 상한(화면 높이의 80%) */
  const frameSize = () => {
    const el = frame.current;
    const height = typeof window === 'undefined' ? 0 : window.innerHeight * 0.8;
    return { width: el?.clientWidth ?? 0, height: height || Number.POSITIVE_INFINITY };
  };
  /** 처음 열 때 · 내용이 바뀔 때 · (사람이 손대지 않았으면) 칸 폭이 바뀔 때 — 화면에 맞춤으로 연다 */
  const open = () => {
    const size = frameSize();
    if (size.width <= 0) return;
    const next = openScale(layout, size, openAt ?? DETAIL_STEPS.labelOnly);
    setFitted({ fit: next.fit, cut: next.cut });
    setScale(next.scale);
  };
  /** 화면에 맞춤 — 그림 전체가 칸에 들게(키우지는 않음, 읽기 어려운 배율이어도 맞춤) */
  const fit = () => {
    const size = frameSize();
    const next = openScale(
      layout,
      size.width > 0 ? size : { width: layout.width + 40, height: size.height },
      0,
    );
    setFitted({ fit: next.fit, cut: false });
    zoom(next.fit);
  };
  const content = `${layout.width}x${layout.height}:${layout.nodes.map((n) => n.id).join(',')}`;
  useLayoutEffect(() => {
    touched.current = false;
    open();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 내용(content)이 바뀔 때만 다시 맞춘다
  }, [content]);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      if (!touched.current) open();
    });
    watch.observe(el);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 칸 크기만 본다
  }, [content]);
  const fitOn = Math.abs(scale - fitted.fit) < 0.005;
  /** 작은 지도 — 지금 보이는 칸 자리(그림 좌표) */
  const [view, setView] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const readView = () => {
    const el = frame.current;
    if (!el) return;
    setView({
      x: el.scrollLeft / scale,
      y: el.scrollTop / scale,
      w: el.clientWidth / scale,
      h: el.clientHeight / scale,
    });
  };
  useEffect(readView, [scale, content]); // 배율 · 내용이 바뀔 때 다시 읽음
  /** 작은 지도를 접었나 — 접으면 단추만 남아 그림 오른쪽 아래를 가리지 않는다 */
  const [mapFolded, setMapFolded] = useState(false);
  const mapOn =
    minimap && view.w > 0 && (layout.width + 16 > view.w + 1 || layout.height + 16 > view.h + 1);
  const mapScale = Math.min(MINIMAP_W / (layout.width + 16), MINIMAP_H / (layout.height + 16));
  const moveTo = (x: number, y: number) => {
    const el = frame.current;
    if (!el) return;
    el.scrollLeft = x * scale - el.clientWidth / 2;
    el.scrollTop = y * scale - el.clientHeight / 2;
  };
  /** 그림 안 어디서든 + · - · 0(맞춤) */
  const onZoomKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === '+' || event.key === '=') zoom(scale + 0.1);
    else if (event.key === '-') zoom(scale - 0.1);
    else if (event.key === '0') fit();
    else return;
    event.preventDefault();
  };
  /** 자세함 — 배율이 낮으면 덜 그린다(사람이 고른 것보다 더 그리지는 않음) */
  const detail =
    scale < DETAIL_STEPS.boxOnly ? 'box' : scale < DETAIL_STEPS.labelOnly ? 'label' : 'full';
  /** 선 위 짧은 글 — 자세함이 충분할 때(배율 90% 이상 · 선이 적을 때)만, 아니면 번호만(뜻은 짝 표) */
  const showShort =
    detail === 'full' && scale >= SHORT_LABELS.scale && edges.length <= SHORT_LABELS.edges;
  const near = useMemo(() => neighborhood(edges, selected), [edges, selected]);
  /** 마우스를 올린 선 — 자리가 없어 감춘 이름도 그 선은 보인다 */
  const [hoverEdge, setHoverEdge] = useState<string | null>(null);
  const labelSpots = useMemo(
    () =>
      showShort
        ? placeShortLabels(layout.edges, layout.nodes)
        : new Map<string, Rect & { side: 'right' | 'left' }>(),
    [showShort, layout],
  );
  const groupColor = useMemo(
    () =>
      new Map((cluster?.groups ?? []).flatMap((g) => (g.color ? [[g.id, g.color] as const] : []))),
    [cluster?.groups],
  );
  const names = useMemo(() => new Map(nodes.map((n) => [n.id, n.label])), [nodes]);
  const current = focus ?? selected ?? layout.nodes[0]?.id ?? null;
  const unroutedCount = clusterView?.unrouted.length ?? 0;
  const routing = clusterView !== null && clusterView.done < clusterView.total;
  const alt = `${title} — 상자 ${nodes.length} · 선 ${edges.length}${unroutedCount ? ` · 배선 못 한 선 ${unroutedCount}` : ''}`;
  // 찾은 상자로 화면을 옮긴다(무리 배치 — 큰 그림)
  const firstHit = highlight && highlight.size ? [...highlight][0] : null;
  useEffect(() => {
    if (!cluster || !firstHit) return;
    boxes.current.get(firstHit)?.scrollIntoView?.({ block: 'center', inline: 'center' });
  }, [cluster, firstHit]);

  const choose = (id: string | null, how?: { shift: boolean }) => {
    onSelect(id, how);
    if (id) {
      const count = neighborhood(edges, id).nodes.size;
      setSaid(`${names.get(id) ?? ''} 고름 — 이웃 ${count}`);
    } else {
      setSaid('고름 풂');
    }
  };

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    const direction = KEYS[event.key];
    if (direction) {
      event.preventDefault();
      const next = nextNode(layout.nodes, id, direction);
      if (next) {
        setFocus(next);
        boxes.current.get(next)?.focus();
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      choose(null);
    } else if (event.key === 'Enter' && onOpen && id === selected) {
      event.preventDefault();
      onOpen(id);
    }
  };

  return (
    <figure
      data-design-id={designId}
      className="m-0 flex min-w-0 flex-col gap-2"
      onKeyDown={onZoomKey}
    >
      <figcaption className="sr-only">{alt}</figcaption>
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>
      <div
        className="flex flex-wrap items-center gap-1 text-md"
        role="toolbar"
        aria-label={`${title} 보기 크기`}
      >
        <button
          type="button"
          onClick={fit}
          data-design-id={toolIds?.fit}
          aria-pressed={fitOn}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover aria-pressed:border-brand-primary aria-pressed:bg-state-selected"
        >
          맞춤
        </button>
        <button
          type="button"
          onClick={() => zoom(scale + 0.1)}
          data-design-id={toolIds?.zin}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover"
        >
          크게
        </button>
        <button
          type="button"
          onClick={() => zoom(scale - 0.1)}
          data-design-id={toolIds?.zout}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover"
        >
          작게
        </button>
        <button
          type="button"
          onClick={() => zoom(1)}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover"
        >
          원래 크기로
        </button>
        <span className="text-text-muted">{Math.round(scale * 100)}%</span>
        {!fitOn && scale > fitted.fit + 0.005 ? (
          <span className="text-text-muted">
            · 그림이 칸보다 큼 — 끌어 옮기거나 [맞춤]으로 전체를 봅니다
          </span>
        ) : null}
        {routing ? (
          <span className="text-text-muted" role="status">
            선 잇는 중 {clusterView.done}/{clusterView.total}
          </span>
        ) : null}
        {!routing && unroutedCount > 0 ? (
          <button
            type="button"
            aria-pressed={showUnrouted}
            onClick={() => setShowUnrouted((on) => !on)}
            className="rounded-md border border-tone-warning-border bg-tone-warning-bg px-2 text-tone-warning-fg aria-pressed:border-2"
          >
            배선 못 한 선 {unroutedCount}
          </button>
        ) : null}
      </div>
      <div className="relative">
        <div
          ref={frame}
          onScroll={minimap ? readView : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="max-h-[80vh] cursor-grab overflow-auto active:cursor-grabbing rounded-card border border-surface-border bg-surface-sunken"
        >
          <div style={{ width: (layout.width + 16) * scale, height: (layout.height + 16) * scale }}>
            <div
              role="group"
              aria-label={alt}
              className="relative origin-top-left"
              style={{
                width: layout.width + 16,
                height: layout.height + 16,
                padding: 8,
                transform: `scale(${scale})`,
              }}
            >
              <div className="relative" style={{ width: layout.width, height: layout.height }}>
                <svg
                  aria-hidden="true"
                  width={layout.width}
                  height={layout.height}
                  className="absolute top-0 left-0"
                >
                  <defs>
                    <Arrow id={markerId('arrow', false)} color="var(--mlaa-color-text-muted)" />
                    <Arrow id={markerId('arrow', true)} color="var(--mlaa-color-brand-primary)" />
                    {notation?.({
                      id: (name) => markerId(name, false),
                      color: 'var(--mlaa-color-text-muted)',
                    })}
                    {notation?.({
                      id: (name) => markerId(name, true),
                      color: 'var(--mlaa-color-brand-primary)',
                    })}
                  </defs>
                  {clusterView?.frames.map((f) => {
                    const color = f.open ? groupColor.get(f.id) : undefined;
                    return (
                      <g key={f.id || 'none'}>
                        <rect
                          x={f.x + 0.5}
                          y={f.y + 0.5}
                          width={f.w - 1}
                          height={f.h - 1}
                          rx={8}
                          fill="var(--mlaa-color-frame-raised)"
                          stroke="var(--mlaa-color-surface-border)"
                          strokeDasharray={f.open ? undefined : '6 4'}
                        />
                        {color ? (
                          <rect
                            x={f.x + 0.6}
                            y={f.y + 0.6}
                            width={f.w - 1.2}
                            height={f.h - 1.2}
                            rx={8}
                            fill={color}
                            fillOpacity={0.07}
                            stroke={color}
                            strokeOpacity={0.4}
                            strokeWidth={1.2}
                          />
                        ) : null}
                        <text
                          x={f.x + 12}
                          y={f.y + 18}
                          fill={color ?? 'var(--mlaa-color-text-muted)'}
                          fontSize="var(--mlaa-font-size-sm)"
                          fontWeight={700}
                        >
                          {f.label} · {f.count}
                        </text>
                        {f.loose ? (
                          <text
                            x={f.x + 16}
                            y={f.y + f.loose.y + 14}
                            fill="var(--mlaa-color-text-muted)"
                            fontSize="var(--mlaa-font-size-xs)"
                          >
                            {LOOSE_TITLE}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                  {layout.bands.map((band) => (
                    <g key={band.id || 'none'}>
                      <rect
                        x={band.x + 0.5}
                        y={band.y + 0.5}
                        width={band.w - 1}
                        height={band.h - 1}
                        rx={8}
                        fill="var(--mlaa-color-frame-raised)"
                        stroke="var(--mlaa-color-surface-border-strong)"
                        strokeDasharray="6 4"
                      />
                      <text
                        x={band.x + 12}
                        y={band.y + 18}
                        fill="var(--mlaa-color-text-muted)"
                        fontSize="var(--mlaa-font-size-md)"
                        fontWeight={700}
                      >
                        {band.label}
                      </text>
                    </g>
                  ))}
                  {layout.edges.map((edge) => {
                    const on = near.edges.has(edge.id);
                    const stressed = emphasis
                      ? (emphasis.edges?.has(edge.id) ??
                        (emphasis.nodes.has(edge.from) && emphasis.nodes.has(edge.to)))
                      : false;
                    const dim = (selected !== null && !on) || (emphasis !== undefined && !stressed);
                    const width = (on ? 2 : 1.25) + Math.min(4, Math.log2(edge.weight ?? 1));
                    return (
                      <g
                        key={edge.id}
                        opacity={dim ? 0.25 : 1}
                        onMouseEnter={edge.short ? () => setHoverEdge(edge.id) : undefined}
                        onMouseLeave={edge.short ? () => setHoverEdge(null) : undefined}
                      >
                        <path
                          data-graph-edge={edge.id}
                          d={pathOf(edge.points, curve ? 10 : 0)}
                          fill="none"
                          stroke={
                            on
                              ? 'var(--mlaa-color-brand-primary)'
                              : edge.warn
                                ? 'var(--mlaa-color-tone-review-fg)'
                                : (edge.color ?? 'var(--mlaa-color-text-muted)')
                          }
                          strokeWidth={width}
                          strokeDasharray={
                            edge.warn ? '2 5' : edge.marks?.dashed ? '5 4' : undefined
                          }
                          strokeLinecap={edge.warn ? 'round' : undefined}
                          markerStart={markerUrl(edge.marks?.start, on)}
                          markerEnd={markerUrl(
                            edge.marks?.end === undefined ? 'arrow' : edge.marks.end,
                            on,
                          )}
                        />
                        {edge.number ? (
                          <>
                            <rect
                              x={edge.at[0] - pillWidth(edge.number) / 2}
                              y={edge.at[1] - 8}
                              width={pillWidth(edge.number)}
                              height={16}
                              rx={8}
                              fill="var(--mlaa-color-surface-raised)"
                              stroke={
                                on
                                  ? 'var(--mlaa-color-brand-primary)'
                                  : 'var(--mlaa-color-text-muted)'
                              }
                            />
                            <text
                              x={edge.at[0]}
                              y={edge.at[1] + 3.5}
                              textAnchor="middle"
                              fontSize="var(--mlaa-font-size-xs)"
                              fontWeight={700}
                              fill="var(--mlaa-color-text-default)"
                            >
                              {edge.number}
                            </text>
                          </>
                        ) : null}
                        {showShort &&
                        edge.short &&
                        (labelSpots.has(edge.id) || on || hoverEdge === edge.id) ? (
                          <text
                            data-graph-edge-name={labelSpots.has(edge.id) ? 'placed' : 'shown'}
                            data-graph-edge-of={edge.id}
                            textAnchor={labelSpots.get(edge.id)?.side === 'left' ? 'end' : 'start'}
                            x={
                              labelSpots.get(edge.id)?.side === 'left'
                                ? edge.at[0] - (edge.number ? pillWidth(edge.number) / 2 : 0) - 3
                                : edge.at[0] + (edge.number ? pillWidth(edge.number) / 2 : 0) + 3
                            }
                            y={edge.at[1] + 4}
                            fontSize="var(--mlaa-font-size-xs)"
                            fill="var(--mlaa-color-text-default)"
                            stroke="var(--mlaa-color-surface-sunken)"
                            strokeWidth={3}
                            paintOrder="stroke"
                          >
                            {shortText(edge.short)}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </svg>
                {clusterView?.frames.map((f) =>
                  f.links.length || f.folded ? (
                    <div
                      key={`chips-${f.id}`}
                      className="absolute flex flex-wrap items-center gap-1 text-xs text-text-muted"
                      style={{ left: f.x + 12, top: f.y + 24, maxWidth: f.w - 24 }}
                    >
                      {f.folded ? <span>접은 상자 {f.folded}</span> : null}
                      {f.links.slice(0, 3).map((link) =>
                        cluster?.onOpenGroups ? (
                          <button
                            key={link.id}
                            type="button"
                            onClick={() => cluster.onOpenGroups?.([f.id, link.id])}
                            className="rounded-sm border border-surface-border bg-surface-raised px-1 hover:bg-state-hover"
                          >
                            ↔ {link.label} {link.count}
                          </button>
                        ) : (
                          <span
                            key={link.id}
                            className="rounded-sm border border-surface-border bg-surface-raised px-1"
                          >
                            ↔ {link.label} {link.count}
                          </span>
                        ),
                      )}
                      {f.links.length > 3 ? <span>외 {f.links.length - 3}</span> : null}
                    </div>
                  ) : null,
                )}
                {layout.nodes.map((node) => {
                  const on = node.id === selected;
                  const neighbor = near.nodes.has(node.id);
                  const dim =
                    (selected !== null && !on && !neighbor) ||
                    (emphasis !== undefined && !emphasis.nodes.has(node.id));
                  const hit =
                    (highlight?.has(node.id) ?? false) ||
                    (showUnrouted && unroutedEnds.has(node.id));
                  return (
                    <button
                      key={node.id}
                      ref={(el) => {
                        if (el) boxes.current.set(node.id, el);
                        else boxes.current.delete(node.id);
                      }}
                      type="button"
                      data-graph-node={node.id}
                      tabIndex={node.id === current ? 0 : -1}
                      aria-pressed={on}
                      aria-label={`${node.label} — ${node.kind}${node.sub ? ' · ' + node.sub : ''}${node.mark ? ' · ' + node.mark : ''}${(node.tagsAll ?? node.tags)?.length ? ' · ' + (node.tagsAll ?? node.tags)!.join(' · ') : ''}`}
                      onClick={(event) =>
                        choose(on && !event.shiftKey ? null : node.id, { shift: event.shiftKey })
                      }
                      onDoubleClick={onOpen ? () => onOpen(node.id) : undefined}
                      onFocus={() => setFocus(node.id)}
                      onKeyDown={(event) => onKey(event, node.id)}
                      className={cn(
                        'absolute flex flex-col items-start gap-0.5 overflow-hidden rounded-md border px-2 py-1 text-left shadow-sm transition-opacity *:shrink-0',
                        renderBody ? 'justify-start' : 'justify-center',
                        TONE[node.tone ?? 'plain'],
                        on && 'border-brand-primary',
                        hit && 'border-2 border-tone-review-border',
                        dim && 'opacity-30',
                      )}
                      style={{
                        left: node.x,
                        top: node.y,
                        width: node.w,
                        height: node.h,
                        ...(node.stripe ? { borderTop: `3px solid ${node.stripe}` } : {}),
                        ...(node.ring
                          ? { outline: `1.5px dashed ${node.ring}`, outlineOffset: 2 }
                          : {}),
                        ...(on
                          ? {
                              boxShadow:
                                '0 0 0 2px color-mix(in srgb, var(--mlaa-color-brand-primary) 35%, transparent)',
                            }
                          : {}),
                      }}
                    >
                      {detail === 'box' ? null : renderHead ? (
                        renderHead(node)
                      ) : (
                        <span className="flex w-full items-center gap-1">
                          <b className="truncate text-md text-text-strong">{node.label}</b>
                          {node.mark ? (
                            <span className="ml-auto shrink-0 rounded-sm border border-tone-warning-border bg-tone-warning-bg px-1 text-xs text-tone-warning-fg">
                              미정
                            </span>
                          ) : null}
                        </span>
                      )}
                      {renderBody ? (
                        renderBody(node, detail)
                      ) : (
                        <>
                          {detail === 'full' ? (
                            <small className="w-full truncate text-sm text-text-muted">
                              [{node.kind}]
                            </small>
                          ) : null}
                          {detail === 'full' && node.sub ? (
                            <small className="w-full truncate text-sm text-text-default">
                              {node.sub}
                            </small>
                          ) : null}
                        </>
                      )}
                      {detail === 'full' && node.tags?.length ? (
                        clusterView ? (
                          <span
                            data-graph-tags=""
                            className="flex w-full flex-col border-t border-dotted border-surface-divider"
                          >
                            {node.tags.map((tag) => (
                              <small
                                key={tag}
                                className="w-full truncate text-xs leading-4 whitespace-nowrap text-text-muted"
                              >
                                {tag}
                              </small>
                            ))}
                          </span>
                        ) : (
                          <small className="w-full truncate text-xs text-text-muted">
                            {node.tags.join(' · ')}
                          </small>
                        )
                      ) : null}
                    </button>
                  );
                })}
                {/* 꼬리표를 「+n」으로 줄인 상자를 고르면 — 이어진 영역 전부를 상자 아래에 펼침 */}
                {layout.nodes.map((node) =>
                  node.id === selected &&
                  detail === 'full' &&
                  node.tagsAll &&
                  node.tags &&
                  / \+\d+$/.test(node.tags.at(-1) ?? '') ? (
                    <div
                      key={`all-${node.id}`}
                      role="list"
                      aria-label={`${node.label} — 이어진 것 전부`}
                      data-graph-tags-all=""
                      className="absolute z-10 flex max-w-80 flex-wrap gap-x-3 gap-y-0.5 rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-xs text-text-default shadow-md"
                      style={{ left: node.x, top: node.y + node.h + 4, minWidth: node.w }}
                    >
                      {node.tagsAll.map((tag) => (
                        <span key={tag} role="listitem" className="whitespace-nowrap">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null,
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* 작은 지도 — 그림 밖 아래 줄(그림의 상자를 덮지 않음) */}
      {mapOn ? (
        <div className="flex items-end justify-end gap-2 pt-2">
          <button
            type="button"
            aria-expanded={!mapFolded}
            onClick={() => setMapFolded((on) => !on)}
            className="rounded-sm border border-surface-border bg-surface-raised px-1.5 text-xs text-text-muted hover:bg-state-hover"
          >
            {mapFolded ? '작은 지도 ▴' : '작은 지도 접기 ▾'}
          </button>
          {!mapFolded ? (
            <svg
              role="img"
              aria-label="작은 지도 — 누르면 그 자리로 옮김"
              data-graph-minimap=""
              width={(layout.width + 16) * mapScale}
              height={(layout.height + 16) * mapScale}
              className="cursor-pointer rounded-md border border-surface-border bg-surface-raised shadow-sm"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                moveTo((event.clientX - box.left) / mapScale, (event.clientY - box.top) / mapScale);
              }}
            >
              {layout.nodes.map((n) => (
                <rect
                  key={n.id}
                  x={(n.x + 8) * mapScale}
                  y={(n.y + 8) * mapScale}
                  width={Math.max(1, n.w * mapScale)}
                  height={Math.max(1, n.h * mapScale)}
                  fill="var(--mlaa-color-text-muted)"
                  fillOpacity={0.5}
                />
              ))}
              <rect
                x={view.x * mapScale}
                y={view.y * mapScale}
                width={view.w * mapScale}
                height={view.h * mapScale}
                fill="none"
                stroke="var(--mlaa-color-brand-primary)"
                strokeWidth={1.5}
              />
            </svg>
          ) : null}
        </div>
      ) : null}
    </figure>
  );
}
