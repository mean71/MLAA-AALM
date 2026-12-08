import { useState } from 'react';

import { formatWhen } from '../../../shared/lib/when';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useDataDesignRefresh, useDesignTrash } from '../api/data-design';
import { KINDS, type DesignKind } from '../model/forms';
import { RestoreButton } from './design-editor';

/**
 * 데이터 설계의 휴지통 — 보관한 테이블 · 컬럼 · 관계 · 규칙을 종류마다 보고 되살린다. 옮긴 때가 늦은 것부터, 25줄씩.
 */
export function DesignTrash({ projectId, canWrite }: { projectId: string; canWrite: boolean }) {
  const [kind, setKind] = useState<DesignKind>('table');
  const [page, setPage] = useState(1);
  const trashed = useDesignTrash(projectId, kind, page, true);
  const refresh = useDataDesignRefresh(projectId);
  type Row = NonNullable<typeof trashed.data>['items'][number];

  return (
    <section aria-label="데이터 설계 휴지통" className="flex flex-col gap-2">
      <div role="group" aria-label="휴지통의 종류" className="flex flex-wrap gap-2">
        {(Object.keys(KINDS) as DesignKind[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => {
              setKind(value);
              setPage(1);
            }}
            className={
              'rounded-full border px-3 py-1 text-md ' +
              (kind === value
                ? 'border-brand-primary bg-state-selected text-text-strong'
                : 'border-surface-border bg-surface-raised text-text-muted hover:bg-state-hover')
            }
          >
            {KINDS[value]}
          </button>
        ))}
      </div>
      {trashed.isError && !trashed.data ? (
        <ErrorState
          error={trashed.error}
          onRetry={() => void trashed.refetch()}
          retrying={trashed.isFetching}
        />
      ) : (
        <DataTable<Row>
          label={`휴지통의 ${KINDS[kind]}`}
          columns={[
            {
              key: 'no',
              header: '번호',
              cell: (row) => <span className="font-mono">{row.no}</span>,
            },
            { key: 'title', header: '이름', className: 'min-w-48', cell: (row) => row.title ?? '' },
            { key: 'at', header: '옮긴 때', cell: (row) => formatWhen(row.trashed_at) },
            ...(canWrite
              ? [
                  {
                    key: 'actions',
                    header: '줄 동작',
                    cell: (row: Row) => (
                      <RestoreButton
                        record={{ id: row.id, version: row.version }}
                        label={row.title ?? row.no ?? ''}
                        onDone={() => void refresh()}
                      />
                    ),
                  },
                ]
              : []),
          ]}
          rows={trashed.data?.items}
          rowKey={(row) => row.id}
          emptyText={`휴지통에 ${KINDS[kind]}이(가) 없습니다 — 보관한 것은 여기 머뭅니다`}
          paging={{ page, size: 25, total: trashed.data?.total ?? 0, onPage: setPage }}
        />
      )}
    </section>
  );
}
