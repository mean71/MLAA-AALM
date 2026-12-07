import {
  useId,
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
      markerWidth="7"
      markerHeight="7"
      orient="auto-start-reverse"
    >
      <path d="M0,0 L10,5 L0,10 z" fill={color} />
    </marker>
  );
}

/** 자세함 줄이기의 문턱[가설 — 실측 뒤 고침]: 이 배율 아래면 둘째 줄 · 꼬리표를 빼고, 더 아래면 글을 빼고 상자만(읽어 주는 이름은 그대로) */
export const DETAIL_STEPS = { labelOnly: 0.6, boxOnly: 0.35 } as const;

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
  layout: givenLayout,
  notation,
}: {
  /** 그림 이름 — 대체 글의 머리 */
  title: string;
  nodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  /** 띠 배치를 쓸 때의 띠 — `layout`을 주면 쓰지 않는다 */
  bands?: readonly GraphBand[];
  orientation?: Orientation;
  selected: string | null;
  onSelect: (id: string | null) => void;
  highlight?: ReadonlySet<string>;
  designId?: string;
  boxWidth?: number;
  /** 띠 한 줄의 상자 수 상한(큰 그림 — 띠 안에서 줄을 바꿈) */
  wrap?: number;
  /** 배율(0.25 ~ 2.5) — 주면 쓰는 화면이 쥐고, 없으면 부품이 쥔다(처음 100%) */
  zoom?: number;
  onZoom?: (value: number) => void;
  /** 다른 배치기(묶음 격자 · 나무 · 흐름)로 계산한 자리 — 주면 띠 배치를 하지 않는다 */
  layout?: GraphLayout;
  /** ③ 표기 — 선 끝 표지 */
  notation?: GraphNotation;
}) {
  const layout = useMemo(
    () => givenLayout ?? layoutGraph(nodes, edges, bands ?? [], { orientation, boxWidth, wrap }),
    [givenLayout, nodes, edges, bands, orientation, boxWidth, wrap],
  );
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
  const zoom = (next: number) => {
    const value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next * 100) / 100));
    setOwnScale(value);
    onZoom?.(value);
    setSaid(`배율 ${Math.round(value * 100)}%`);
  };
  /** 화면에 맞춤 — 그림 전체가 보이는 칸의 폭 · 높이에 들게(키우지는 않음) */
  const fit = () => {
    const width = frame.current?.clientWidth ?? layout.width;
    const height = frame.current?.clientHeight || Number.POSITIVE_INFINITY;
    zoom(
      Math.min(
        1,
        (width - 24) / Math.max(1, layout.width + 16),
        (height - 24) / Math.max(1, layout.height + 16),
      ),
    );
  };
  /** 그림 안 어디서든 + · - · 0(맞춤) */
  const onZoomKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === '+' || event.key === '=') zoom(scale + 0.1);
    else if (event.key === '-') zoom(scale - 0.1);
    else if (event.key === '0') fit();
    else return;
    event.preventDefault();
  };
  const topLabel = givenLayout !== undefined || orientation === 'columns';
  /** 자세함 — 배율이 낮으면 덜 그린다(사람이 고른 것보다 더 그리지는 않음) */
  const detail =
    scale < DETAIL_STEPS.boxOnly ? 'box' : scale < DETAIL_STEPS.labelOnly ? 'label' : 'full';
  const near = useMemo(() => neighborhood(edges, selected), [edges, selected]);
  const names = useMemo(() => new Map(nodes.map((n) => [n.id, n.label])), [nodes]);
  const current = focus ?? selected ?? layout.nodes[0]?.id ?? null;
  const alt = `${title} — 상자 ${nodes.length} · 선 ${edges.length}`;

  const choose = (id: string | null) => {
    onSelect(id);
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
          onClick={() => zoom(scale - 0.1)}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover"
        >
          축소
        </button>
        <button
          type="button"
          onClick={() => zoom(scale + 0.1)}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover"
        >
          확대
        </button>
        <button
          type="button"
          onClick={fit}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover"
        >
          화면에 맞춤
        </button>
        <button
          type="button"
          onClick={() => zoom(1)}
          className="rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover"
        >
          100%
        </button>
        <span className="text-text-muted">{Math.round(scale * 100)}%</span>
      </div>
      <div
        ref={frame}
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
                      y={topLabel ? band.y + 20 : band.y + band.h / 2 + 4}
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
                  const dim = selected !== null && !on;
                  return (
                    <g key={edge.id} opacity={dim ? 0.25 : 1}>
                      <polyline
                        points={edge.points.map((p) => p.join(',')).join(' ')}
                        fill="none"
                        stroke={
                          on ? 'var(--mlaa-color-brand-primary)' : 'var(--mlaa-color-text-muted)'
                        }
                        strokeWidth={on ? 2 : 1.25}
                        strokeDasharray={edge.marks?.dashed ? '6 4' : undefined}
                        markerStart={markerUrl(edge.marks?.start, on)}
                        markerEnd={markerUrl(
                          edge.marks?.end === undefined ? 'arrow' : edge.marks.end,
                          on,
                        )}
                      />
                      <circle
                        cx={edge.at[0]}
                        cy={edge.at[1]}
                        r={9}
                        fill="var(--mlaa-color-surface-raised)"
                        stroke={
                          on ? 'var(--mlaa-color-brand-primary)' : 'var(--mlaa-color-text-muted)'
                        }
                      />
                      <text
                        x={edge.at[0]}
                        y={edge.at[1] + 3.5}
                        textAnchor="middle"
                        fontSize="var(--mlaa-font-size-xs)"
                        fill="var(--mlaa-color-text-default)"
                      >
                        {edge.number}
                      </text>
                    </g>
                  );
                })}
              </svg>
              {layout.nodes.map((node) => {
                const on = node.id === selected;
                const neighbor = near.nodes.has(node.id);
                const dim = selected !== null && !on && !neighbor;
                const hit = highlight?.has(node.id) ?? false;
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
                    aria-label={`${node.label} — ${node.kind}${node.sub ? ' · ' + node.sub : ''}${node.mark ? ' · ' + node.mark : ''}${node.tags?.length ? ' · ' + node.tags.join(' · ') : ''}`}
                    onClick={() => choose(on ? null : node.id)}
                    onFocus={() => setFocus(node.id)}
                    onKeyDown={(event) => onKey(event, node.id)}
                    className={cn(
                      'absolute flex flex-col items-start justify-center gap-0.5 overflow-hidden rounded-md border px-2 py-1 text-left shadow-sm transition-opacity',
                      TONE[node.tone ?? 'plain'],
                      on && 'ring-2 ring-brand-primary',
                      hit && 'border-2 border-tone-warning-border',
                      dim && 'opacity-40',
                    )}
                    style={{ left: node.x, top: node.y, width: node.w, height: node.h }}
                  >
                    {detail === 'box' ? null : (
                      <span className="flex w-full items-center gap-1">
                        <b className="truncate text-md text-text-strong">{node.label}</b>
                        {node.mark ? (
                          <span className="ml-auto shrink-0 rounded-sm border border-tone-warning-border bg-tone-warning-bg px-1 text-xs text-tone-warning-fg">
                            미정
                          </span>
                        ) : null}
                      </span>
                    )}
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
                    {detail === 'full' && node.tags?.length ? (
                      <small className="w-full truncate text-xs text-text-muted">
                        {node.tags.join(' · ')}
                      </small>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
