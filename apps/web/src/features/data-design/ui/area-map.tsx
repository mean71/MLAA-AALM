import { useMemo, useState } from 'react';

import { RelationGraph } from '../../../shared/ui/relation-graph';
import type { GraphEdge, GraphNode } from '../../../shared/ui/relation-graph/layout';
import { areaColor } from '../model/area-color';
import { areaLayers, layerLabel } from '../model/area-layers';
import type { SubjectLink, SubjectSummary } from '../model/data-design';

/** 한 층에 한 줄로 놓는 영역 수 — 넘으면 그 층 안에서 줄을 바꾼다 */
const WRAP = 6;

/**
 * 영역 개요 — 주제 영역을 참조 방향의 층으로 놓은 그림. 위가 기반, 아래로 갈수록 그 위에 얹힌 영역.
 * 상자 = 영역(테이블 수 · 영역 안 관계 · 다른 영역과 관계), 화살표 = 위 영역을 아래 영역이 참조(숫자 = 두 영역 사이 관계 수).
 * 건너뛰는 참조는 기본으로 접고 「모든 선」으로 편다. 선 굵기 = 관계 수.
 * 한 번 누르면 그 영역에 닿는 선만 남고 나머지는 흐려진다 · 두 번 누르면(고른 상자에서 Enter) 그 영역을 연다 · Shift를 누른 채 누르면 여럿 고르기(연 영역에 넣고 뺌)
 */
export function AreaMap({
  subjects,
  links,
  opened,
  hits,
  onToggle,
  onOpen,
}: {
  subjects: readonly SubjectSummary[];
  links: readonly SubjectLink[];
  opened: readonly string[];
  /** 찾은 테이블이 있는 영역 — 강조 */
  hits?: ReadonlySet<string>;
  /** Shift를 누른 채 누름 — 연 영역에 넣고 뺌 */
  onToggle: (name: string) => void;
  /** 두 번 누름 — 그 영역 하나를 연다 */
  onOpen: (name: string) => void;
}) {
  const [allLines, setAllLines] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const counts = new Map(subjects.map((s) => [s.name, s.tables]));
  const shape = useMemo(() => areaLayers(subjects, links), [subjects, links]);
  const skipped = shape.edges.filter((edge) => edge.skip).length;
  const bands = useMemo(
    () =>
      shape.layers.map((_, index) => ({
        id: `L${index}`,
        label: layerLabel(index, shape.layers.length),
      })),
    [shape],
  );
  const nodes = useMemo<GraphNode[]>(() => {
    const byName = new Map(subjects.map((s) => [s.name, s]));
    const names = subjects.map((s) => s.name);
    return shape.layers.flatMap((layer, index) =>
      layer.map((name) => {
        const s = byName.get(name)!;
        return {
          id: name,
          key: name,
          label: name,
          kind: `테이블 ${s.tables}`,
          sub: `영역 안 관계 ${s.inner} · 다른 영역과 ${s.cross}`,
          band: `L${index}`,
          tone: opened.includes(name) ? 'system' : 'plain',
          stripe: areaColor(name, names),
        };
      }),
    );
  }, [shape, subjects, opened]);
  const edges = useMemo<GraphEdge[]>(
    () =>
      shape.edges
        .filter((edge) => allLines || !edge.skip)
        .map((edge) => ({
          id: `${edge.from}>${edge.to}`,
          from: edge.from,
          to: edge.to,
          number: edge.count,
          weight: edge.count,
          ...(edge.back ? { label: `반대 방향 ${edge.back}` } : {}),
        })),
    [shape, allLines],
  );
  const pairs = shape.edges.filter((edge) => edge.back).length;
  const rising = shape.edges.filter((edge) => edge.up).length;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-md text-text-muted">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer select-none">범례</summary>
          위가 기반, 아래로 갈수록 그 위에 얹힌 영역 · 화살표 = 위 영역을 아래 영역이 참조 · 선의
          숫자 · 굵기 = 두 영역 사이 관계 수 · 한 번 누르면 그 영역의 선만, 두 번 누르면 그 영역을
          엶 · Shift를 누른 채 누르면 여럿 골라 「연 영역을 ERD로 보기」 · 층은 참조 방향에서
          계산합니다 — 한 영역이 다른 영역을 참조하면 참조되는 쪽이 위입니다.
          {skipped
            ? ` 건너뛰는 참조(A → C인데 A → B → C로도 이어진 것) ${skipped}개는 접어 둡니다.`
            : ''}
          {pairs
            ? ` 서로 참조하는 영역 쌍 ${pairs}개는 많은 쪽을 방향으로 삼았습니다(선의 이름에 반대 방향 수).`
            : ''}
          {rising
            ? ` 위로 오르는 화살표 ${rising}개 = 영역끼리 돌아가며 참조하는 고리 — 관계가 적은 쪽을 거스르는 선으로 두었습니다.`
            : ''}
        </details>
        {skipped ? (
          <button
            type="button"
            aria-pressed={allLines}
            onClick={() => setAllLines((on) => !on)}
            className="ml-auto rounded-md border border-surface-border bg-surface-raised px-2 hover:bg-state-hover aria-pressed:border-brand-primary"
          >
            {allLines ? '모든 선' : `모든 선 (접힌 ${skipped})`}
          </button>
        ) : null}
      </div>
      <RelationGraph
        designId="PG-DSN-20:d-map"
        title="주제 영역 층 그림"
        nodes={nodes}
        edges={edges}
        bands={bands}
        orientation="rows"
        wrap={WRAP}
        selected={chosen}
        onSelect={(id, how) => {
          if (id && how?.shift) onToggle(id);
          else setChosen(id);
        }}
        onOpen={onOpen}
        openAt={1}
        minimap
        lane={44}
        renderHead={(node) => (
          <span className="flex w-full items-center gap-2">
            <span
              aria-hidden
              className="inline-block size-2 shrink-0 rounded-full"
              style={{ background: node.stripe }}
            />
            <b className="truncate text-md text-text-strong">{node.label}</b>
            <b className="ml-auto shrink-0 text-md text-text-strong" title="테이블 수">
              {counts.get(node.id)}
            </b>
          </span>
        )}
        renderBody={(node, detail) =>
          detail === 'full' && node.sub ? (
            <small className="line-clamp-2 w-full text-sm leading-4 text-text-muted">
              {node.sub}
            </small>
          ) : null
        }
        {...(hits && hits.size ? { highlight: hits } : {})}
      />
    </div>
  );
}
