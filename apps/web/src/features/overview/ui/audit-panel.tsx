import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';

import type {
  GetAuditLogsData,
  GetAuditLogsResponse,
} from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { t } from '../../../shared/i18n/t';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';

type AuditRow = NonNullable<GetAuditLogsResponse['items']>[number] & { key: string };
export type AuditTarget = Pick<NonNullable<GetAuditLogsData['query']>, 'target_id' | 'target_kind'>;
const SIZE = 50;
const columns: readonly Column<AuditRow>[] = [
  {
    key: 'at',
    header: t('audit.at'),
    cell: (row) =>
      row.at
        ? new Date(row.at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
        : t('audit.none'),
  },
  {
    key: 'actor',
    header: t('audit.actor'),
    cell: (row) => (
      <span className="break-all">
        {row.acc_id ?? t('audit.none')}
        {row.conn_id ? (
          <span className="block">{t('audit.connection', { id: row.conn_id })}</span>
        ) : null}
      </span>
    ),
  },
  { key: 'action', header: t('audit.action'), cell: (row) => row.action_id ?? t('audit.none') },
  {
    key: 'target',
    header: t('audit.target'),
    cell: (row) => (
      <span className="break-all">
        {row.target_kind ? (
          <span className="block">{row.target_kind}</span>
        ) : (
          <span className="block text-text-muted">종류 정보 없음</span>
        )}
        {row.target_id ?? t('audit.none')}
      </span>
    ),
  },
  {
    key: 'version',
    header: t('audit.version'),
    cell: (row) =>
      row.from_ver == null && row.to_ver == null
        ? t('audit.none')
        : t('audit.transition', { from: row.from_ver ?? '—', to: row.to_ver ?? '—' }),
  },
  { key: 'basis', header: t('audit.basis'), cell: (row) => row.basis ?? t('audit.none') },
  { key: 'origin', header: t('audit.origin'), cell: (row) => row.origin ?? t('audit.none') },
  {
    key: 'decision',
    header: t('audit.decision'),
    cell: (row) => (
      <span
        className={
          row.decision === '거부'
            ? 'font-bold text-tone-danger-fg'
            : row.decision === '버전 불일치'
              ? 'font-bold text-tone-warning-fg'
              : ''
        }
      >
        {row.decision ?? t('audit.none')}
      </span>
    ),
  },
];

/** 대상이 없는 조회는 조직 화면에서만 쓴다. */
export function AuditPanel({ target }: { target: AuditTarget }) {
  const [page, setPage] = useState(1);
  const audits = useQ('Q-0019-09', { query: { ...target, page, size: SIZE } });
  if (
    audits.isError &&
    audits.error instanceof HttpError &&
    (audits.error.status === 403 || audits.error.status === 404)
  ) {
    return (
      <p role="alert" className="text-tone-danger-fg">
        {t('audit.forbidden')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-md text-text-muted">
        대상 종류나 프로젝트 정보가 없는 사건도 있습니다. 대상 ID만으로 종류나 프로젝트를 판단할 수
        없습니다.
      </p>
      {audits.isError ? (
        <ErrorState
          error={audits.error}
          onRetry={() => void audits.refetch()}
          retrying={audits.isFetching}
        />
      ) : null}
      {!audits.isError || audits.data ? (
        <DataTable
          label={t('audit.table')}
          columns={columns}
          rows={
            audits.data
              ? (audits.data.items ?? []).map((row, index) => ({ ...row, key: String(index) }))
              : undefined
          }
          rowKey={(row) => row.key}
          emptyText={t('audit.empty')}
          paging={
            audits.data
              ? { page, size: SIZE, total: audits.data.total ?? 0, onPage: setPage }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
