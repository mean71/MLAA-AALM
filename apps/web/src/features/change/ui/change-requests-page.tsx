import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { getProjectsProjectIdChangeRequestsOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { asChangeRequests, changeCount, type ChangeRequest } from '../model/change-requests';

export function formatWhen(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
    : '';
}

/** 변경 요청 목록 — 요청마다 한 줄, 낸 시각 최신 순. 기본은 열린 요청만 */
export function ChangeRequestsPage({ projectId }: { projectId: string }) {
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(1);
  const allList = useQuery(
    getProjectsProjectIdChangeRequestsOptions({
      path: { project_id: projectId },
      query: { page: all ? page : 1, size: 50 },
    }),
  );
  const openList = useQuery(
    getProjectsProjectIdChangeRequestsOptions({
      path: { project_id: projectId },
      query: { status: '열림', page: all ? 1 : page, size: 50 },
    }),
  );
  const list = all ? allList : openList;

  if (list.isError && !list.data) {
    if (list.error instanceof HttpError) {
      const shape = problemShape(list.error);
      if (shape === 'not-found' || shape === 'action-blocked') {
        return <NotFoundState onHome={() => window.location.assign('/')} />;
      }
    }
    return (
      <ErrorState
        error={list.error}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  }

  const requests = list.data
    ? asChangeRequests(list.data)
        .slice()
        .sort((a, b) => b.change_request_at.localeCompare(a.change_request_at))
    : undefined;
  const columns: ReadonlyArray<Column<ChangeRequest>> = [
    {
      key: 'when',
      header: t('chg.col.when'),
      cell: (row) => (
        <Link
          to={`/projects/${projectId}/changes/${row.id}`}
          className="font-semibold text-text-link underline"
        >
          {formatWhen(row.change_request_at)}
        </Link>
      ),
    },
    { key: 'reason', header: t('chg.col.reason'), cell: (row) => row.reason ?? '' },
    {
      key: 'targets',
      header: t('chg.col.targets'),
      cell: (row) => <span className="font-mono">{row.targets.length}</span>,
    },
    {
      key: 'changes',
      header: t('chg.col.changes'),
      cell: (row) => <span className="font-mono">{changeCount(row)}</span>,
    },
    { key: 'status', header: t('chg.col.status'), cell: (row) => row.status },
  ];

  return (
    <>
      <PageHead
        title={
          requests
            ? t('chg.list.titleCount', {
                open: openList.data?.total ?? 0,
                total: allList.data?.total ?? 0,
              })
            : t('page.changes.title')
        }
      />
      <label className="mb-3 flex items-center gap-2 text-md text-text-strong">
        <input
          type="checkbox"
          className="checkbox"
          checked={all}
          onChange={(event) => {
            setAll(event.target.checked);
            setPage(1);
          }}
        />
        {t('chg.list.showClosed')}
      </label>
      <DataTable
        label={t('chg.list.table')}
        columns={columns}
        rows={requests}
        paging={
          list.data ? { page, size: 50, total: list.data.total ?? 0, onPage: setPage } : undefined
        }
        rowKey={(row) => row.id}
        emptyText={t('chg.list.empty')}
      />
    </>
  );
}
