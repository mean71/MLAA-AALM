import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  getRecordsRecordIdOptions,
  getRecordsRecordIdTraceLinksOptions,
} from '../../../shared/api/generated/@tanstack/react-query.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';

function ReferencedRecord({ projectId, recordId }: { projectId: string; recordId: string }) {
  const record = useQuery(getRecordsRecordIdOptions({ path: { record_id: recordId } }));
  if (record.isError && !record.data)
    return (
      <span>
        {recordId} <Button onClick={() => void record.refetch()}>{t('common.retry')}</Button>
      </span>
    );
  if (!record.data) return <span>{recordId}</span>;
  const data = record.data;
  const title = (data.no + ' ' + (data.title ?? '')).trim();
  return (
    <span className="flex flex-col gap-1">
      {data.kind === '요구' ? (
        <Link
          to={
            '/projects/' +
            encodeURIComponent(projectId) +
            '/requirements/' +
            encodeURIComponent(recordId)
          }
          className="text-text-link underline"
        >
          {title}
        </Link>
      ) : (
        <span>{title}</span>
      )}
      <span className="text-sm text-text-muted">
        {t('trace.currentVersion', { version: data.version })}
      </span>
    </span>
  );
}

/** 계약의 출발 기록 조건으로 나가는 링크를 읽는다. 낡음은 서버가 계산한 값을 표시한다. */
export function TraceLinksPanel({ projectId, recordId }: { projectId: string; recordId: string }) {
  const [page, setPage] = useState(1);
  const links = useQuery(
    getRecordsRecordIdTraceLinksOptions({
      path: { record_id: recordId },
      query: { from_id: recordId, page, size: 50 },
    }),
  );
  if (links.isError && !links.data) {
    if (
      links.error instanceof HttpError &&
      ['not-found', 'action-blocked'].includes(problemShape(links.error))
    )
      return <NotFoundState onHome={() => window.location.assign('/')} />;
    return (
      <ErrorState
        error={links.error}
        onRetry={() => void links.refetch()}
        retrying={links.isFetching}
      />
    );
  }
  const rows = links.data?.items
    ?.filter((row) => row.to_id && row.to_id !== recordId)
    .map((row, index) => ({ ...row, key: String(index) }));
  return (
    <section aria-label={t('trace.outgoing')}>
      <h2 className="mb-3 text-xl font-bold text-text-strong">{t('trace.outgoing')}</h2>
      <DataTable
        label={t('trace.table')}
        columns={[
          { key: 'kind', header: t('trace.kind'), cell: (row) => row.kind },
          {
            key: 'record',
            header: t('trace.record'),
            cell: (row) => <ReferencedRecord projectId={projectId} recordId={row.to_id!} />,
          },
          {
            key: 'version',
            header: t('trace.version'),
            cell: (row) => <span className="font-mono">{row.to_ver}</span>,
          },
          {
            key: 'state',
            header: t('trace.state'),
            cell: (row) => (
              <span className="flex flex-col gap-1">
                {row.stale ? (
                  <span className="text-tone-warning-fg">{t('trace.stale')}</span>
                ) : null}
                {row.archref ? <span>{t('trace.archived')}</span> : null}
              </span>
            ),
          },
        ]}
        rows={rows}
        rowKey={(row) => row.key}
        emptyText={t('trace.empty')}
        paging={
          links.data ? { page, size: 50, total: links.data.total ?? 0, onPage: setPage } : undefined
        }
      />
    </section>
  );
}
