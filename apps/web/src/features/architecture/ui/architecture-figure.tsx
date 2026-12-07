import { useMemo, useState } from 'react';

import { Skeleton } from '../../../shared/ui/base/skeleton';
import { RelationGraph } from '../../../shared/ui/relation-graph';
import { useArchitectureView } from '../api/architecture';
import { graphOf, VIEWS, type ViewId } from '../model/architecture';

/**
 * 뷰 그림 하나 — 정의서의 절 · 문서 보기 · 그림 모아 보기가 함께 쓴다. 뷰 화면과 같은 조회 · 같은 배치라 그림이 어긋나지 않는다.
 * 요소가 없으면 그림 자리에 안내 글을 둔다.
 */
export function ArchitectureFigure({
  projectId,
  view,
  designId,
  withRelations = false,
}: {
  projectId: string;
  view: ViewId;
  designId?: string;
  /** 그림 아래 선 번호의 뜻(출발 → 도착 · 주고받는 것)을 함께 — 종이처럼 표가 따로 없는 자리 */
  withRelations?: boolean;
}) {
  const query = useArchitectureView(projectId, view);
  const [selected, setSelected] = useState<string | null>(null);
  const graph = useMemo(
    () => (query.data ? graphOf(view, query.data.elements, query.data.relations) : null),
    [query.data, view],
  );
  const label = VIEWS.find((v) => v.id === view)?.label ?? '';
  if (query.isError) {
    return (
      <p role="alert" className="text-tone-danger-fg">
        {label} 그림을 불러오지 못했습니다
      </p>
    );
  }
  if (!graph) {
    return (
      <div role="status" aria-label="불러오는 중">
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (!graph.nodes.length) {
    return (
      <p className="rounded-card border border-surface-border p-4 text-text-default">
        그릴 요소가 없습니다 — 아키텍처 뷰에서 요소를 먼저 적습니다
      </p>
    );
  }
  const names = new Map(query.data?.elements.map((e) => [e.id, e.title]));
  const figure = (
    <RelationGraph
      designId={designId}
      title={`${label} 뷰 그림`}
      nodes={graph.nodes}
      edges={graph.edges}
      bands={graph.bands}
      orientation={view === 'deployment' ? 'columns' : 'rows'}
      selected={selected}
      onSelect={setSelected}
      boxWidth={168}
    />
  );
  if (!withRelations) return figure;
  return (
    <div className="flex flex-col gap-2">
      {figure}
      {query.data?.relations.length ? (
        <ol aria-label={`${label} 그림의 선`} className="flex flex-col gap-0.5 text-md">
          {query.data.relations.map((r, i) => (
            <li key={r.id + i}>
              <span className="font-mono">{i + 1}.</span> {names.get(r.from_id)} →{' '}
              {names.get(r.to_id)}
              {r.what ? ' — ' + r.what : ''}
              {r.tech ? ' [' + r.tech + ']' : ''}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-md">요소 사이 통신 관계가 없습니다 — 미정</p>
      )}
    </div>
  );
}
