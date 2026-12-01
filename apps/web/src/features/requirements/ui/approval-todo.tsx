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

/** 결재 요청을 승인 화면에서 열 수 있는 대상 종류 — 요구는 요구 상세, 기능 영역(요구사항 문서)은 기능 영역 편집 */
function openable(row: ApprovalRequest, areas: boolean): boolean {
  return row.target_kind === '요구' || (areas && row.target_kind === '요구사항 문서');
}

/**
 * 결재할 일 옆 패널 — 줄을 누르면 그 요청으로 승인 화면을 연다.
 * 요구는 요구 상세, 기능 영역은 목록의 기능 영역 편집(onOpenArea)에서 승인한다.
 */
export function ApprovalTodoPanel({
  projectId,
  onClose,
  onOpenArea,
}: {
  projectId: string;
  onClose: () => void;
  onOpenArea?: (areaId: string, requestId: string) => void;
}) {
  const navigate = useNavigate();
  const people = useProjectPeople(projectId);
  const { me } = useSession();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(25);
  const requests = useApprovalRequests(projectId, page, size);
  const openRequest = (row: ApprovalRequest) => {
    if (row.target_kind === '요구사항 문서') {
      onOpenArea?.(row.target_id, row.id);
      return;
    }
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
              // 옆 패널은 좁다 — 대상 칸 하나에 번호 · 이름(줄바꿈)과 종류 · 버전을 함께 두어 글자가 한 자씩 꺾이지 않게 한다
              key: 'target',
              header: t('apr.todo.col.target'),
              className: 'min-w-40 break-words',
              cell: (row) => {
                const text = `${row.target_no ?? ''} ${row.target_title ?? ''}`.trim();
                return (
                  <div className="flex flex-col gap-0.5">
                    {openable(row, !!onOpenArea) ? (
                      <button
                        type="button"
                        className="rounded-sm text-left font-semibold break-words text-text-link underline"
                        onClick={() => openRequest(row)}
                      >
                        {text}
                      </button>
                    ) : (
                      <span title={t('apr.todo.noScreen')} className="break-words">
                        {text}
                      </span>
                    )}
                    <span className="text-md text-text-muted">
                      {[row.target_kind ?? '', `${t('apr.todo.col.version')} ${row.target_version}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                );
              },
            },
            {
              key: 'who',
              header: t('apr.todo.col.who'),
              cell: (row) => (
                <div className="flex flex-col gap-0.5">
                  <span>{personLabel(people, row.requester_id, me?.id)}</span>
                  <span className="text-md whitespace-nowrap text-text-muted">
                    {requestedWhen(row.at)}
                  </span>
                </div>
              ),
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
