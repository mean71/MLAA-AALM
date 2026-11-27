import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  getProjectsOptions,
  getProjectsQueryKey,
} from '../../../shared/api/generated/@tanstack/react-query.gen';
import type { GetProjectsResponse } from '../../../shared/api/generated/types.gen';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { CreateProjectDialog } from '../../foundation/project-settings';

type ProjectRow = NonNullable<GetProjectsResponse['items']>[number];

const PAGE_SIZE = 25;
const DIALOG = 'new-project';

const COLUMNS: ReadonlyArray<Column<ProjectRow>> = [
  {
    key: 'name',
    header: t('projects.col.name'),
    cell: (row) => (
      <Link
        to={`/projects/${encodeURIComponent(row.id ?? '')}`}
        className="rounded-sm font-semibold text-text-link underline"
      >
        {row.name}
      </Link>
    ),
  },
];

/**
 * 로그인 뒤 첫 화면 — 내가 볼 수 있는 프로젝트. 고르면 그 프로젝트가 열린다.
 * 프로젝트는 업무 계정으로 만든다: 소유자 계정에는 만들기 단추가 보이지 않는다.
 */
export function DashboardPage({ canCreate }: { canCreate: boolean }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const projects = useQuery(getProjectsOptions({ query: { page, size: PAGE_SIZE } }));

  const setDialog = (open: boolean) => {
    const next = new URLSearchParams(search);
    if (open) {
      next.set('dialog', DIALOG);
    } else {
      next.delete('dialog');
    }
    setSearch(next, { replace: !open });
  };

  if (projects.isError && !projects.data) {
    return (
      <ErrorState
        error={projects.error}
        onRetry={() => void projects.refetch()}
        retrying={projects.isFetching}
      />
    );
  }

  return (
    <>
      <PageHead
        title={t('page.projects.title')}
        actions={
          canCreate ? (
            <Button variant="primary" onClick={() => setDialog(true)}>
              {t('project.create.title')}
            </Button>
          ) : undefined
        }
      />
      <DataTable
        label={t('projects.table')}
        columns={COLUMNS}
        rows={projects.data ? (projects.data.items ?? []) : undefined}
        rowKey={(row) => row.id ?? ''}
        emptyText={t('projects.empty')}
        paging={
          projects.data
            ? { page, size: PAGE_SIZE, total: projects.data.total ?? 0, onPage: setPage }
            : undefined
        }
      />
      {canCreate && search.get('dialog') === DIALOG ? (
        <CreateProjectDialog
          onClose={() => setDialog(false)}
          onCreated={(projectId) => {
            void queryClient.invalidateQueries({ queryKey: getProjectsQueryKey() });
            navigate(`/projects/${encodeURIComponent(projectId)}`);
          }}
        />
      ) : null}
    </>
  );
}
