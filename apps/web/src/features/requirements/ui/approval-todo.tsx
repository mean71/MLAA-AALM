import { useState } from 'react';
import { useNavigate } from 'react-router';

import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useSession } from '../../foundation/auth';
import { useApprovalRequests, type ApprovalRequest } from '../api/approval-requests';
import { requestedWhen } from './approval-request-action';

const SIZES = [25, 50, 100] as const;

/** 요구사항 목록 위 띠 — 결재할 일이 있을 때만 보인다 */
export function ApprovalTodoBand({
  projectId,
  open,
  onToggle,
}: {
  projectId: string;
  open: boolean;
  onToggle: () => void;
}) {
  const requests = useApprovalRequests(projectId, 1, 25);
  const total = requests.data?.total ?? 0;
  if (!total) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-card border border-tone-warning-border bg-tone-warning-bg px-3 py-2">
      <Button data-design-id="PG-REQ-01:b-todo" aria-expanded={open} onClick={onToggle}>
        {t('apr.todo', { n: total })}
      </Button>
      <span className="text-md text-text-muted">{t('apr.todo.help')}</span>
    </div>
  );
}

/** 결재할 일 옆 패널 — 줄을 누르면 그 요청으로 승인 화면(요구 상세)을 연다 */
export function ApprovalTodoPanel({
  projectId,
  onClose,
}: {
  projectId: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const people = useProjectPeople(projectId);
  const { me } = useSession();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(25);
  const requests = useApprovalRequests(projectId, page, size);
  const openRequest = (row: ApprovalRequest) => {
    if (row.target_kind !== '요구') return;
    void navigate(
      `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(row.target_id)}?approval_request=${encodeURIComponent(row.id)}`,
    );
  };
  return (
    <aside
      data-design-id="PG-REQ-01:t-todo"
      aria-label={t('apr.todo.title')}
      data-screen-id="PG-REQ-01-approval-requests"
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-text-strong">{t('apr.todo.title')}</h2>
        <Button onClick={onClose} aria-label={t('apr.todo.title') + ' 닫기'}>
          ×
        </Button>
      </div>
      <p className="mb-3 text-md text-text-muted">{t('apr.todo.help')}</p>
      {requests.isError && !requests.data ? (
        <ErrorState
          error={requests.error}
          onRetry={() => void requests.refetch()}
          retrying={requests.isFetching}
        />
      ) : (
        <DataTable
          label={t('apr.todo.table')}
          columns={[
            {
              key: 'target',
              header: t('apr.todo.col.target'),
              cell: (row) => {
                const text = `${row.target_no ?? ''} ${row.target_title ?? ''}`.trim();
                return row.target_kind === '요구' ? (
                  <button
                    type="button"
                    className="rounded-sm text-left font-semibold text-text-link underline"
                    onClick={() => openRequest(row)}
                  >
                    {text}
                  </button>
                ) : (
                  <span title={t('apr.todo.noScreen')}>{text}</span>
                );
              },
            },
            {
              key: 'kind',
              header: t('apr.todo.col.kind'),
              cell: (row) => row.target_kind ?? '',
            },
            {
              key: 'version',
              header: t('apr.todo.col.version'),
              cell: (row) => row.target_version,
            },
            {
              key: 'who',
              header: t('apr.todo.col.who'),
              cell: (row) => personLabel(people, row.requester_id, me?.id),
            },
            {
              key: 'at',
              header: t('apr.todo.col.at'),
              className: 'whitespace-nowrap',
              cell: (row) => requestedWhen(row.at),
            },
          ]}
          rows={requests.data?.items}
          rowKey={(row) => row.id}
          onRowClick={openRequest}
          emptyText={t('apr.todo.empty')}
          paging={
            requests.data
              ? {
                  page,
                  size,
                  total: requests.data.total,
                  onPage: setPage,
                  sizes: SIZES,
                  onSize: (next) => {
                    setSize(next as (typeof SIZES)[number]);
                    setPage(1);
                  },
                }
              : undefined
          }
        />
      )}
    </aside>
  );
}
