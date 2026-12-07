import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { cn } from '../../lib/cn';
import {
  layoutGraph,
  neighborhood,
  nextNode,
  type Direction,
  type EdgeEnd,
  type GraphBand,
  type GraphEdge,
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
};

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2.5;

/** 선 끝 표지 — 화살표 · 막대(one) · 까마귀발(many), 빈 동그라미(선택). 끝이 상자 변(x=20)에 닿는다 */
const END_PATHS: Record<'arrow' | EdgeEnd, string> = {
  arrow: 'M10,0 L20,5 L10,10 z',
  one: 'M14,0 L14,10 M4,5 L20,5',
  many: 'M8,5 L20,0 M8,5 L20,5 M8,5 L20,10 M8,0 L8,10',
};

function endMarkers(color: string, suffix: string): ReactNode[] {
  const shapes = [
    ...(['arrow', 'one', 'many'] as const).map((shape) => [shape, false] as const),
    ...(['one', 'many'] as const).map((shape) => [shape, true] as const),
  ];
  return shapes.map(([shape, optional]) => (
    <marker
      key={`${shape}${optional ? '-opt' : ''}${suffix}`}
      id={`relation-graph-${shape}${optional ? '-opt' : ''}${suffix}`}
      viewBox="-12 0 32 10"
      refX="20"
      refY="5"
      markerWidth="24"
      markerHeight="12"
      markerUnits="userSpaceOnUse"
      orient="auto-start-reverse"
    >
      <path
        d={END_PATHS[shape]}
        fill={shape === 'arrow' ? color : 'none'}
        stroke={color}
        strokeWidth={1.25}
      />
      {optional ? (
        <circle
          cx={-4}
          cy={5}
          r={3.5}
          fill="var(--mlaa-color-surface-raised)"
          stroke={color}
          strokeWidth={1.25}
        />
      ) : null}
    </marker>
  ));
}

function markerOf(shape: EdgeEnd | 'arrow' | undefined, optional: boolean, on: boolean) {
  if (!shape) return undefined;
  return `url(#relation-graph-${shape}${optional && shape !== 'arrow' ? '-opt' : ''}${on ? '-on' : ''})`;
}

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
}: {
  /** 그림 이름 — 대체 글의 머리 */
  title: string;
  nodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  bands: readonly GraphBand[];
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
}) {
  const layout = useMemo(
    () => layoutGraph(nodes, edges, bands, { orientation, boxWidth, wrap }),
    [nodes, edges, bands, orientation, boxWidth, wrap],
  );
  const [focus, setFocus] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const boxes = useRef(new Map<string, HTMLButtonElement>());
  const frame = useRef<HTMLDivElement>(null);
  const [ownScale, setOwnScale] = useState(1);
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
        className="max-h-[80vh] overflow-auto rounded-card border border-surface-border bg-surface-sunken"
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
                  {endMarkers('var(--mlaa-color-text-muted)', '')}
                  {endMarkers('var(--mlaa-color-brand-primary)', '-on')}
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
                      x={orientation === 'rows' ? band.x + 12 : band.x + 12}
                      y={orientation === 'rows' ? band.y + band.h / 2 + 4 : band.y + 20}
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
                        strokeDasharray={edge.ends?.dashed ? '6 4' : undefined}
                        markerStart={markerOf(edge.ends?.from, false, on)}
                        markerEnd={markerOf(
                          edge.ends ? edge.ends.to : 'arrow',
                          edge.ends?.optional ?? false,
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
                    <span className="flex w-full items-center gap-1">
                      <b className="truncate text-md text-text-strong">{node.label}</b>
                      {node.mark ? (
                        <span className="ml-auto shrink-0 rounded-sm border border-tone-warning-border bg-tone-warning-bg px-1 text-xs text-tone-warning-fg">
                          미정
                        </span>
                      ) : null}
                    </span>
                    <small className="w-full truncate text-sm text-text-muted">[{node.kind}]</small>
                    {node.sub ? (
                      <small className="w-full truncate text-sm text-text-default">
                        {node.sub}
                      </small>
                    ) : null}
                    {node.tags?.length ? (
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
