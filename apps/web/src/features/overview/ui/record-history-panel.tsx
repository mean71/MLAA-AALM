import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { getRecordsRecordIdVersionsOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import { t } from '../../../shared/i18n/t';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { AuditPanel, type AuditTarget } from './audit-panel';

export function RecordHistoryPanel({
  recordId,
  kind,
}: {
  recordId: string;
  kind: AuditTarget['target_kind'];
}) {
  const [search, setSearch] = useSearchParams();
  const audit = search.get('history') === 'audit';
  const [page, setPage] = useState(1);
  const id = useId();
  const versions = useQuery({
    ...getRecordsRecordIdVersionsOptions({
      path: { record_id: recordId },
      query: { page, size: 25 },
    }),
    enabled: !audit,
  });
  return (
    <section className="rounded-card border border-surface-border bg-surface-raised p-4">
      <div role="group" aria-label={t('history.kind')} className="mb-3 flex gap-2">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={audit === value}
            className={
              audit === value
                ? 'rounded-md bg-state-selected px-3 py-2 font-bold text-text-strong'
                : 'rounded-md px-3 py-2 text-text-muted'
            }
            aria-controls={id}
            onClick={() => {
              const next = new URLSearchParams(search);
              if (value) next.set('history', 'audit');
              else next.delete('history');
              setSearch(next, { replace: true });
            }}
          >
            {t(value ? 'history.audit' : 'history.versions')}
          </button>
        ))}
      </div>
      <div id={id}>
        {audit ? (
          <AuditPanel key={recordId} target={{ target_id: recordId, target_kind: kind }} />
        ) : (
          <>
            <h2 className="mb-3 text-xl font-bold text-text-strong">{t('req.detail.versions')}</h2>
            {versions.isError ? (
              <ErrorState
                error={versions.error}
                onRetry={() => void versions.refetch()}
                retrying={versions.isFetching}
              />
            ) : null}
            {!versions.isError || versions.data ? (
              <DataTable
                label={t('req.detail.versions')}
                columns={[
                  {
                    key: 'ver',
                    header: t('req.versions.ver'),
                    cell: (item) => (
                      <span className="font-mono">
                        {item.ver}
                        {item.approved ? (
                          <span className="ml-2 rounded-sm bg-tone-success-bg px-1 font-sans text-sm text-tone-success-fg">
                            {t('req.versions.approved')}
                          </span>
                        ) : null}
                      </span>
                    ),
                  },
                  {
                    key: 'at',
                    header: t('req.versions.at'),
                    cell: (item) =>
                      item.record_version_at
                        ? new Date(item.record_version_at).toLocaleString('ko-KR', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '',
                  },
                  {
                    key: 'actor',
                    header: t('audit.actor'),
                    cell: (item) => item.acc_id ?? t('audit.none'),
                  },
                  { key: 'origin', header: t('req.versions.origin'), cell: (item) => item.origin },
                ]}
                rows={versions.data ? (versions.data.items ?? []) : undefined}
                rowKey={(item) => String(item.ver)}
                emptyText={t('req.versions.empty')}
                paging={
                  versions.data
                    ? { page, size: 25, total: versions.data.total ?? 0, onPage: setPage }
                    : undefined
                }
              />
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
