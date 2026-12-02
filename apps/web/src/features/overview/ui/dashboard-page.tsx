import { useProjectRefresh } from '../api/projects';
import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import type { GetProjectsResponse } from '../../../shared/api/generated/types.gen';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { CreateProjectDialog } from '../../foundation/project-settings';

type ProjectRow = NonNullable<GetProjectsResponse['items']>[number];

const SIZES = [25, 50, 100] as const;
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
  {
    key: 'state',
    header: t('settings.state'),
    className: 'whitespace-nowrap',
    cell: (row) =>
      row.archived ? (
        <StatusBadge tone="warning">{t('settings.state.archived')}</StatusBadge>
      ) : (
        t('settings.state.active')
      ),
  },
];

/**
 * 로그인 뒤 첫 화면 — 내가 볼 수 있는 프로젝트. 고르면 그 프로젝트가 열린다.
 * 프로젝트 표는 서버 쪽 나누기(한 쪽 50줄 — 25 · 50 · 100).
 * 만들기 단추는 프로젝트를 만들 권한(조직 범위)이 있는 계정에만 보인다 — 소유자 계정 포함. 만들면 그 프로젝트로 들어간다.
 */
export function DashboardPage({ canCreate }: { canCreate: boolean }) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(50);
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const refresh = useProjectRefresh();
  const projects = useQ('Q-0019-08', { query: { page, size } });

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
        titleDesignId="PG-HOME-01:title"
        title={t('page.projects.title')}
        actions={
          canCreate ? (
            <Button
              data-design-id="PG-HOME-01:b-new"
              variant="primary"
              onClick={() => setDialog(true)}
            >
              {t('project.create.title')}
            </Button>
          ) : undefined
        }
      />
      <div data-design-id="PG-HOME-01:t-prj">
        <DataTable
          label={t('projects.table')}
          columns={COLUMNS}
          rows={projects.data ? (projects.data.items ?? []) : undefined}
          rowKey={(row) => row.id ?? ''}
          emptyText={t('projects.empty')}
          paging={
            projects.data
              ? {
                  page,
                  size,
                  total: projects.data.total ?? 0,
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
      </div>
      {canCreate && search.get('dialog') === DIALOG ? (
        <CreateProjectDialog
          onClose={() => setDialog(false)}
          onCreated={(projectId) => {
            void refresh();
            navigate(`/projects/${encodeURIComponent(projectId)}`);
          }}
        />
      ) : null}
    </>
  );
}
