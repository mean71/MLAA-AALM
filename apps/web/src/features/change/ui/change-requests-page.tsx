import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { useSession } from '../../foundation/auth';
import {
  asChangeRequests,
  CHANGE_STATUSES,
  changeCount,
  changeFieldName,
  statusTone,
  type ChangeRequest,
  type ChangeTarget,
} from '../model/change-requests';

export function formatWhen(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
    : '';
}

const SIZES = [25, 50, 100] as const;
const ALL = '모두';
const OPEN_LINK =
  'inline-flex h-8 items-center rounded-md border border-brand-primary bg-brand-primary px-3 font-semibold text-brand-on-primary hover:bg-brand-primary-hover';

/** 대상 기록의 번호와 제목 — 그 기록의 조회에서 */
export function TargetName({
  target,
  more = 0,
}: {
  target: ChangeTarget | undefined;
  more?: number;
}) {
  const record = useQ(
    'Q-0023-02',
    { path: { record_id: target?.target_id ?? '' } },
    { enabled: !!target },
  );
  if (!target) {
    return <span className="text-text-muted">{t('chg.cmp.empty')}</span>;
  }
  const head = record.data
    ? `${record.data.no ?? ''} ${record.data.title ?? ''}`.trim()
    : record.isError
      ? t('chg.target.hidden')
      : '…';
  return (
    <span>
      {head}
      {more > 0 ? (
        <span className="ml-1 text-text-muted">{t('chg.list.moreTargets', { n: more })}</span>
      ) : null}
    </span>
  );
}

/** 바꿀 기록 고르기 — 승인본이 있는 요구에서 고르면 그 상세를 [변경 요청으로 올리기]가 열린 채로 연다 */
function PickRecord({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const approved = useQ('Q-0023-08', {
    path: { project_id: projectId },
    query: { state: '승인', page: 1, size: 100 },
  });
  const rows = approved.data?.items ?? [];
  return (
    <div className="mb-4 flex flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-4">
      {approved.isError ? (
        <p role="alert" className="text-tone-danger-fg">
          {t('chg.pick.failed')}
        </p>
      ) : (
        <SelectField
          label={t('chg.pick.label')}
          value=""
          disabled={!approved.data || rows.length === 0}
          onChange={(event) => {
            if (event.target.value) {
              void navigate(
                `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(event.target.value)}?propose=1`,
              );
            }
          }}
        >
          <option value="">
            {approved.data
              ? rows.length
                ? t('chg.pick.placeholder')
                : t('chg.pick.none')
              : t('common.loading')}
          </option>
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              {`${row.no ?? ''} ${row.title ?? ''}`.trim()}
            </option>
          ))}
        </SelectField>
      )}
      <p className="text-md text-text-muted">{t('chg.pick.hint')}</p>
      <div>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </div>
  );
}

/**
 * 변경 요청 목록 — 요청마다 한 줄, 낸 시각 최신 순. 기본 조건은 상태 = 열림.
 * 서버는 지금 프로젝트의 요청 전부를 한 번에 준다 — 상태 조건 · 쪽 나누기는 받은 전부에서 화면이 한다.
 */
export function ChangeRequestsPage({ projectId }: { projectId: string }) {
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice;
  const [status, setStatus] = useState<string>('열림');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);
  const [open, setOpen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const list = useQ('Q-0023-07', { path: { project_id: projectId } });
  const permissions = useProjectPermissions(projectId);
  const people = useProjectPeople(projectId);
  const session = useSession();
  const meId = session.me?.id;
  const canPropose =
    !permissions.isError && permissions.data?.actions.includes('P-CHANGE-PROPOSE') === true;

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
        title={t('chg.list.failed')}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  }

  const all = list.data
    ? asChangeRequests(list.data)
        .slice()
        .sort((a, b) => b.change_request_at.localeCompare(a.change_request_at))
    : undefined;
  const filtered = all?.filter((row) => status === ALL || row.status === status);
  const rows = filtered?.slice((page - 1) * size, page * size);
  const openCount = all?.filter((row) => row.status === '열림').length ?? 0;
  const detailPath = (row: ChangeRequest) => `/projects/${projectId}/changes/${row.id}`;
  const toggle = (row: ChangeRequest) => setOpen(open === row.id ? null : row.id);

  const columns: ReadonlyArray<Column<ChangeRequest>> = [
    {
      key: 'expand',
      header: '',
      cell: (row) => (
        <button
          type="button"
          aria-expanded={open === row.id}
          aria-label={t(open === row.id ? 'chg.list.collapse' : 'chg.list.expand')}
          className="rounded-sm px-1 text-text-muted hover:bg-state-hover"
          onClick={() => toggle(row)}
        >
          {open === row.id ? '▾' : '▸'}
        </button>
      ),
    },
    {
      key: 'target',
      header: t('chg.col.target'),
      cell: (row) => <TargetName target={row.targets[0]} more={row.targets.length - 1} />,
    },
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
    { key: 'who', header: t('chg.col.who'), cell: (row) => personLabel(people, row.acc_id, meId) },
    {
      key: 'reason',
      header: t('chg.col.reason'),
      cell: (row) => row.reason || <span className="text-text-muted">{t('chg.cmp.empty')}</span>,
    },
    {
      key: 'status',
      header: t('chg.col.status'),
      cell: (row) => <StatusBadge tone={statusTone(row.status)}>{row.status}</StatusBadge>,
    },
    {
      key: 'apply',
      header: t('chg.col.applyKind'),
      cell: (row) => row.apply_kind ?? <span className="text-text-muted">{t('audit.none')}</span>,
    },
    {
      key: 'when',
      header: t('chg.col.when'),
      cell: (row) => (
        <Link
          to={detailPath(row)}
          className="font-semibold whitespace-nowrap text-text-link underline"
        >
          {formatWhen(row.change_request_at)}
        </Link>
      ),
    },
    {
      key: 'done',
      header: t('chg.col.done'),
      cell: (row) =>
        row.done_at ? (
          <span className="whitespace-nowrap">{formatWhen(row.done_at)}</span>
        ) : (
          <span className="text-text-muted">{t('audit.none')}</span>
        ),
    },
  ];

  return (
    <div data-screen-id="PG-CHG-01">
      <PageHead
        title={
          all
            ? t('chg.list.titleCount', { open: openCount, total: all.length })
            : t('page.changes.title')
        }
        actions={
          canPropose ? (
            <Button aria-expanded={picking} onClick={() => setPicking(!picking)}>
              {t('chg.list.new')}
            </Button>
          ) : null
        }
      />
      {picking && canPropose ? (
        <PickRecord projectId={projectId} onClose={() => setPicking(false)} />
      ) : null}
      {notice ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          {notice}
        </p>
      ) : null}
      <div
        role="search"
        aria-label={t('chg.list.find')}
        className="mb-3 flex flex-wrap items-end gap-3"
      >
        <div className="w-48">
          <SelectField
            label={t('chg.col.status')}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
              setOpen(null);
            }}
          >
            {CHANGE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
            <option value={ALL}>{ALL}</option>
          </SelectField>
        </div>
      </div>
      <DataTable
        label={t('chg.list.table')}
        columns={columns}
        rows={rows}
        paging={
          filtered
            ? {
                page,
                size,
                total: filtered.length,
                onPage: setPage,
                sizes: SIZES,
                onSize: (next) => {
                  setSize(next);
                  setPage(1);
                },
              }
            : undefined
        }
        rowKey={(row) => row.id}
        onRowClick={toggle}
        selectedKey={open ?? undefined}
        expandedRow={(row) =>
          open === row.id ? (
            <div className="flex flex-col gap-2">
              <p>
                <span className="mr-2 font-semibold text-text-strong">{t('chg.col.reason')}</span>
                {row.reason || t('chg.cmp.empty')}
              </p>
              {row.reject_reason ? (
                <p>
                  <span className="mr-2 font-semibold text-text-strong">
                    {t('chg.reject.reason')}
                  </span>
                  {row.reject_reason}
                </p>
              ) : null}
              <ul className="flex flex-col gap-1" aria-label={t('chg.list.summary')}>
                {row.targets.map((target) => (
                  <li key={target.target_id}>
                    <TargetName target={target} />
                    <span className="ml-2 text-text-muted">
                      {target.changes.map((change) => changeFieldName(change, t)).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
              <div>
                <Link to={detailPath(row)} className={OPEN_LINK}>
                  {t('chg.list.open')}
                </Link>
              </div>
            </div>
          ) : null
        }
        emptyText={status === '열림' ? t('chg.list.emptyOpen') : t('chg.list.empty')}
      />
    </div>
  );
}
