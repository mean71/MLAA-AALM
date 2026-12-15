import { useProjectRefresh } from '../api/projects';
import { useQ } from '../../../shared/api/queries.generated';
import { useHomeSummary, workPath } from '../api/home-summary';
import { HomeSummaryPanels, WorkBand } from './home-summary';

import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import type {
  GetProjectsResponse,
  HomeSummaryProject,
} from '../../../shared/api/generated/types.gen';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Tabs } from '../../../shared/ui/base/tabs';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { CreateProjectDialog } from '../../foundation/project-settings';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

type ProjectRow = NonNullable<GetProjectsResponse['items']>[number];

const SIZES = [25, 50, 100] as const;
const DIALOG = 'new-project';
const VIEWS = [
  { id: 'card', label: '카드' },
  { id: 'table', label: '표' },
] as const;
type View = (typeof VIEWS)[number]['id'];

/** 읽은 시각 — 같은 날이면 시각만 */
function clock(at: number): string {
  const date = new Date(at);
  const hm = date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return date.toDateString() === new Date().toDateString()
    ? hm
    : `${date.getMonth() + 1}월 ${date.getDate()}일 ${hm}`;
}

function columns(
  summary: ReadonlyMap<string, HomeSummaryProject> | undefined,
): ReadonlyArray<Column<ProjectRow>> {
  return [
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
    ...(summary
      ? ([
          {
            key: 'work',
            header: '작업 상태',
            cell: (row) => {
              const found = summary.get(row.id ?? '');
              return found ? <WorkBand counts={found.work_counts} /> : null;
            },
          },
          {
            key: 'blocked',
            header: '막힌 작업',
            className: 'whitespace-nowrap text-right',
            cell: (row) => {
              const n = summary.get(row.id ?? '')?.work_counts['차단'] ?? 0;
              return n > 0 ? (
                <Link
                  to={workPath(row.id ?? '', '차단')}
                  className="rounded-sm font-semibold text-text-link underline"
                >
                  {n}
                </Link>
              ) : (
                <span className="text-text-muted">0</span>
              );
            },
          },
          {
            key: 'mine',
            header: '내가 처리할 일',
            className: 'whitespace-nowrap text-right',
            cell: (row) => {
              const open = summary.get(row.id ?? '')?.open ?? {};
              const n = Object.values(open).reduce((total, count) => total + count.mine, 0);
              return n > 0 ? <b>{n}</b> : <span className="text-text-muted">0</span>;
            },
          },
        ] satisfies ReadonlyArray<Column<ProjectRow>>)
      : []),
  ];
}

/**
 * 로그인 뒤 첫 화면 — 내가 볼 수 있는 프로젝트. 고르면 그 프로젝트가 열린다.
 * 프로젝트 표는 서버 쪽 나누기(한 쪽 50줄 — 25 · 50 · 100).
 * 만들기 단추는 프로젝트를 만들 권한(조직 범위)이 있는 계정에만 보인다 — 소유자 계정 포함. 만들면 그 프로젝트로 들어간다.
 */
export function DashboardPage({ canCreate }: { canCreate: boolean }) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(50);
  const [view, setView] = useState<View>('table');
  const [search, setSearch] = useConditionParams();
  const navigate = useNavigate();
  const refresh = useProjectRefresh();
  const projects = useQ('Q-0019-08', { query: { page, size } });
  const summary = useHomeSummary(page, size);
  const byId = summary.data
    ? new Map(summary.data.items.map((item) => [item.project_id, item]))
    : undefined;

  const setDialog = (open: boolean) => {
    const next = new URLSearchParams(search);
    if (open) {
      next.set('dialog', DIALOG);
    } else {
      next.delete('dialog');
    }
    setSearch(next, { replace: !open });
  };

  const tableView = (
    <div data-design-id="PG-HOME-01:t-prj">
      <DataTable
        label={t('projects.table')}
        columns={columns(byId)}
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
  );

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
        note={
          projects.dataUpdatedAt ? (
            <span data-design-id="PG-HOME-01:asof" role="status">
              {clock(projects.dataUpdatedAt)} 기준
            </span>
          ) : undefined
        }
        actions={
          <>
            <Button
              data-design-id="PG-HOME-01:b-re"
              onClick={() => {
                void projects.refetch();
                void summary.refetch();
              }}
            >
              다시 불러오기
            </Button>
            {canCreate ? (
              <Button
                data-design-id="PG-HOME-01:b-new"
                variant="primary"
                onClick={() => setDialog(true)}
              >
                {t('project.create.title')}
              </Button>
            ) : null}
          </>
        }
      />
      {summary.data ? (
        <HomeSummaryPanels summary={summary.data} />
      ) : summary.isError ? (
        <p role="status" className="text-md text-text-muted">
          요약을 불러오지 못했습니다.{' '}
          <button type="button" className="underline" onClick={() => void summary.refetch()}>
            다시 시도
          </button>
        </p>
      ) : (
        <p role="status" className="text-md text-text-muted">
          요약을 세는 중…
        </p>
      )}
      <div data-design-id="PG-HOME-01:f-view">
        <Tabs
          label="내 프로젝트 보기"
          items={VIEWS.map(({ id, label }) => ({ id, label }))}
          value={view}
          onChange={setView}
          variant="pills"
        >
          {view === 'table' ? (
            tableView
          ) : (
            <div data-design-id="PG-HOME-01:c-prj">
              {projects.data && (projects.data.items ?? []).length === 0 ? (
                <p className="text-md text-text-muted">{t('projects.empty')}</p>
              ) : (
                <ul className="grid gap-3 tablet:grid-cols-2 desktop:grid-cols-3">
                  {(projects.data?.items ?? []).map((row) => (
                    <li
                      key={row.id}
                      className="flex h-full flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-4"
                    >
                      <Link
                        to={`/projects/${encodeURIComponent(row.id ?? '')}`}
                        className="rounded-sm text-lg font-semibold text-text-link underline"
                      >
                        {row.name}
                      </Link>
                      {row.archived ? (
                        <span>
                          <StatusBadge tone="warning">{t('settings.state.archived')}</StatusBadge>
                        </span>
                      ) : (
                        <span className="text-md text-text-muted">
                          {t('settings.state.active')}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {projects.data ? (
                <nav
                  aria-label="쪽"
                  className="mt-3 flex items-center gap-2 text-md text-text-muted"
                >
                  <span>
                    {projects.data.total ?? 0}개 가운데 {(page - 1) * size + 1}–
                    {Math.min(projects.data.total ?? 0, page * size)}
                  </span>
                  <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    앞 쪽
                  </Button>
                  <Button
                    disabled={page * size >= (projects.data.total ?? 0)}
                    onClick={() => setPage(page + 1)}
                  >
                    다음 쪽
                  </Button>
                </nav>
              ) : null}
            </div>
          )}
        </Tabs>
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
