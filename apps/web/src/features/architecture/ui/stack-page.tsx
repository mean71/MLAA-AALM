import { useState } from 'react';

import type { ArchitectureElement } from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useArchitectureView } from '../api/architecture';
import { useCanWriteArchitecture } from '../api/write';
import { stackOf, type StackRow } from '../model/stack';
import { isElementKind } from '../model/write-screens';
import { ElementWritePanel } from './element-write';

const ONLY = ['전부', '기술이 빈 요소만'] as const;
type Only = (typeof ONLY)[number];

/**
 * 기술 스택 › 앱별 보기(읽기 + 있는 요소 편집) — 앱(컨테이너)마다 카드, 그 안에 딸린 요소와 기술.
 * 컨테이너 뷰와 배포 뷰의 응답에서 계산한다(새 연산 · 새 칸 없음). 기술이 비면 점선과 「미정」.
 * 기술은 요소 편집 패널의 「기술」 칸에 적는다.
 */
export function ArchitectureStackPage({ projectId }: { projectId: string }) {
  const container = useArchitectureView(projectId, 'container');
  const deployment = useArchitectureView(projectId, 'deployment');
  const canWrite = useCanWriteArchitecture(projectId);
  const [only, setOnly] = useState<Only>('전부');
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const failed = container.isError || deployment.isError;
  const ready = container.data && deployment.data;
  const merged = new Map<string, ArchitectureElement>();
  for (const element of [...(container.data?.elements ?? []), ...(deployment.data?.elements ?? [])])
    merged.set(element.id, element);
  const stack = stackOf([...merged.values()]);
  const keep = (row: StackRow) => only === '전부' || row.empty;

  const line = (row: StackRow) => (
    <li
      key={row.element.id}
      style={{ paddingLeft: row.depth * 16 }}
      className={cn(
        'flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-surface-divider py-2',
        row.empty && 'border border-dashed border-surface-border-strong',
      )}
    >
      <span className="font-mono text-md text-text-muted">{row.element.no}</span>
      <span className="font-semibold text-text-strong">{row.element.title}</span>
      <span className="text-md text-text-muted">
        {row.element.kind}
        {row.element.env ? ` · ${row.element.env}` : ''}
      </span>
      <span className={cn('text-md', row.empty ? 'text-text-muted' : 'text-text-default')}>
        {row.empty ? '미정' : row.element.tech}
      </span>
      {canWrite && isElementKind(row.element.kind) ? (
        <button
          type="button"
          data-design-id="PG-DSN-05:b-edit"
          aria-label={`${row.element.title} 기술 적기`}
          className="ml-auto text-md text-text-link underline"
          onClick={() => {
            setSaved(false);
            setEditing(row.element.id);
          }}
        >
          {row.empty ? '기술 적기' : '고치기'}
        </button>
      ) : null}
    </li>
  );

  return (
    <div data-screen-id="PG-DSN-05">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 data-design-id="PG-DSN-05:title" className="text-xl font-bold text-text-strong">
          기술 스택 · 앱별
        </h2>
        <span className="text-md text-text-muted" role="status">
          {ready ? `요소 ${stack.total} · 기술이 빈 요소 ${stack.missing}` : '…'}
        </span>
        <label className="flex items-center gap-2 text-md text-text-muted">
          빠진 것만
          <select
            data-design-id="PG-DSN-05:only"
            value={only}
            onChange={(event) => setOnly(event.target.value as Only)}
            className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
          >
            {ONLY.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </div>
      {saved ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          저장했습니다
        </p>
      ) : null}
      {failed && !ready ? (
        <ErrorState
          error={container.error ?? deployment.error}
          title="기술 스택을 불러오지 못했습니다"
          onRetry={() => {
            void container.refetch();
            void deployment.refetch();
          }}
        />
      ) : !ready ? (
        <div role="status" aria-label="불러오는 중">
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !stack.total ? (
        <p className="rounded-card border border-surface-border bg-surface-raised p-6 text-text-default">
          컨테이너나 배포 노드가 아직 없습니다 — 아키텍처 뷰에서 요소를 더하면 앱별 기술이 여기에
          보입니다
        </p>
      ) : (
        <div className={cn('grid gap-4', editing && 'desktop:grid-cols-[minmax(0,1fr)_20rem]')}>
          <div data-design-id="PG-DSN-05:t-app" className="flex min-w-0 flex-col gap-4">
            {stack.cards
              .filter((card) => keep(card.app) || card.parts.some(keep))
              .map((card) => (
                <section
                  key={card.app.element.id}
                  aria-label={`앱 ${card.app.element.title}`}
                  className="rounded-card border border-surface-border bg-surface-raised p-4"
                >
                  <ul>{[card.app, ...card.parts].filter(keep).map(line)}</ul>
                </section>
              ))}
            {stack.nodes.some(keep) ? (
              <section
                aria-label="배포 노드"
                className="rounded-card border border-surface-border bg-surface-raised p-4"
              >
                <h3 className="mb-2 text-lg font-bold text-text-strong">배포 노드</h3>
                <ul>{stack.nodes.filter(keep).map(line)}</ul>
              </section>
            ) : null}
            {!stack.cards.some((card) => keep(card.app) || card.parts.some(keep)) &&
            !stack.nodes.some(keep) ? (
              <p role="status" className="text-text-muted">
                기술이 빈 요소가 없습니다 — 「전부」로 돌아가 모두 봅니다
              </p>
            ) : null}
          </div>
          {editing ? (
            <ElementWritePanel
              key={editing}
              projectId={projectId}
              recordId={editing}
              onClose={() => setEditing(null)}
              onSaved={() => {
                setEditing((current) => (current === editing ? null : current));
                setSaved(true);
              }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
