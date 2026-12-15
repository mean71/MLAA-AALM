import { formatWhen } from '../../../shared/lib/when';
import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { useRecord } from '../../../shared/api/use-record';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ListConditionBar } from '../../../shared/ui/list-conditions/list-condition-bar';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { useSession } from '../../foundation/auth';
import { fromVersion, useRechecks } from '../api/rechecks';
import {
  asChangeRequests,
  CHANGE_STATUSES,
  changeCount,
  changeFieldName,
  recordPath,
  statusTone,
  type ChangeRequest,
  type ChangeTarget,
} from '../model/change-requests';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const SIZES = [25, 50, 100] as const;
const ALL = '모두';
/** 대상 기록 종류 — 화면에서 변경 요청을 올릴 수 있는 종류 */
const KINDS = ['요구', '결정'] as const;
const APPLY_KINDS = ['승인본 변경', '제안 반영'] as const;
/** 묶기 — 묶을 열을 앞에 둔 정렬로 같은 묶음의 줄을 붙여 받는다 */
const GROUPINGS = [
  ['', '묶지 않음'],
  ['status', '상태'],
  ['acc_id', '올린 사람'],
  ['apply_kind', '반영 종류'],
] as const;
/** 정렬 — 서버가 받는 열만. 비우면 서버의 기본(낸 시각 최신 순) */
const SORTS = [
  ['', 'chg.sort.recent'],
  ['at', 'chg.sort.oldest'],
  ['-done_at', 'chg.sort.done'],
  ['status', 'chg.sort.status'],
] as const;
type ChangeSort = (typeof SORTS)[number][0];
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
  const record = useRecord({ path: { record_id: target?.target_id ?? '' } }, { enabled: !!target });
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

/**
 * 다시 올리기 — 낡은 요청을 대상 기록의 주인 화면에서 다시 올린다. 요구는 요구 상세가 낡은 요청의 값을 채워 연다.
 * 그 밖의 종류는 값을 채워 여는 화면이 없어 단추를 두지 않고, 여는 화면이 있으면 그 화면으로 가는 길만 둔다.
 */
function AgainLink({
  projectId,
  requestId,
  target,
}: {
  projectId: string;
  requestId: string;
  target: ChangeTarget;
}) {
  const record = useRecord({ path: { record_id: target.target_id } });
  if (!record.data) {
    return null;
  }
  const to = recordPath(projectId, record.data.kind, target.target_id);
  if (record.data.kind === '요구' && to) {
    return (
      <>
        <Link
          to={`${to}?propose=1&again=${encodeURIComponent(requestId)}`}
          className={OPEN_LINK}
          data-action-id="b-again"
          data-design-id="PG-CHG-01:b-again"
        >
          {t('chg.again')}
        </Link>
        <span className="text-md text-text-muted">{t('chg.again.help')}</span>
      </>
    );
  }
  return (
    <>
      {to ? (
        <Link to={to} className={OPEN_LINK} data-design-id="PG-CHG-01:b-again">
          {t('chg.again.open')}
        </Link>
      ) : null}
      <span className="text-md text-text-muted">{t('chg.again.elsewhere')}</span>
    </>
  );
}

/**
 * 재확인 진행 — 반영된 요청이 대상마다 만든 새 버전(본 버전 + 1)이 낳은 재확인 대상의 닫힌 수 / 전체.
 * 서버는 원인 버전 조건을 받지 않아, 원인 기록으로 좁혀 받은 줄에서 그 버전만 센다.
 */
export function RecheckProgress({
  projectId,
  request,
}: {
  projectId: string;
  request: ChangeRequest;
}) {
  const rechecks = useRechecks(
    projectId,
    request.targets.map((target) => ({ cause_rec_id: target.target_id })),
    { closed: true },
  );
  if (rechecks.error) {
    return (
      <p role="alert" className="text-tone-danger-fg">
        {t('recheck.failed')}
      </p>
    );
  }
  if (!rechecks.items || !rechecks.complete) {
    return <p role="status">{t('common.loading')}</p>;
  }
  const items = rechecks.items;
  const mine = request.targets.flatMap((target) =>
    fromVersion(items, target.target_id, target.seen_ver + 1),
  );
  const closed = mine.filter((item) => item.close).length;
  return (
    <p>
      <span className="mr-2 font-semibold text-text-strong">{t('chg.recheck.progress')}</span>
      {t('chg.recheck.count', { closed, total: mine.length })}
      {rechecks.truncated ? (
        <span className="ml-2 text-text-muted">{t('recheck.truncated')}</span>
      ) : null}
    </p>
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
    <div
      data-design-id="PG-CHG-01:f-pick"
      className="mb-4 flex flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-4"
    >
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
 * 상태 · 글자 찾기 · 정렬 · 쪽은 서버 조건으로 보내고, 조건을 바꾸면 1쪽부터 읽는다.
 */
export function ChangeRequestsPage({ projectId }: { projectId: string }) {
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice;
  // 조건은 주소에 남긴다 — 새로 고침 · 뒤로 가기에 유지
  const [search, setSearch, following, changed] = useConditionParams();
  const status = search.get('status') ?? '열림';
  const kind = KINDS.find((value) => value === search.get('kind'));
  const q = search.get('q') ?? '';
  const sort: ChangeSort = SORTS.find(([value]) => value === search.get('sort'))?.[0] ?? '';
  const author = search.get('by') ?? '';
  const applied = APPLY_KINDS.find((value) => value === search.get('apply'));
  const grouping = GROUPINGS.find(([value]) => value === search.get('group'))?.[0] ?? '';
  const [more, setMore] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const rules = [
    ...(author ? [`acc_id:eq:${author}`] : []),
    ...(applied ? [`apply_kind:eq:${applied}`] : []),
  ];
  // 묶으면 묶을 열이 첫 정렬이고, 고른 정렬(없거나 같은 열이면 낸 시각 최신 순)은 묶음 안의 차례다
  const ordered = grouping
    ? `${grouping},${sort && sort.replace('-', '') !== grouping ? sort : '-at'}`
    : sort;
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);
  const [open, setOpen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const path = { project_id: projectId };
  const list = useQ('Q-0023-07', {
    path,
    query: {
      page,
      size: size as 25 | 50 | 100,
      ...(status === ALL ? {} : { status }),
      ...(kind ? { kind } : {}),
      ...(q.trim() ? { q: q.trim() } : {}),
      ...(rules.length ? { filter: rules } : {}),
      ...(ordered ? { sort: ordered } : {}),
    },
  });
  // 머리의 「열림 수 / 전체 수」 — 찾기 조건과 상관없이 서버가 센 수
  const openTotal = useQ('Q-0023-07', { path, query: { status: '열림', page: 1, size: 25 } });
  const allTotal = useQ('Q-0023-07', { path, query: { page: 1, size: 25 } });
  const permissions = useProjectPermissions(projectId);
  const people = useProjectPeople(projectId);
  const session = useSession();
  const meId = session.me?.id;
  const canPropose =
    !permissions.isError && permissions.data?.actions.includes('P-CHANGE-PROPOSE') === true;

  // 없는 프로젝트 · 볼 수 없는 프로젝트만 화면을 갈아 끼운다. 그 밖의 실패는 찾기 칸을 둔 채 표 자리에 알린다
  if (
    list.isError &&
    list.error instanceof HttpError &&
    ['not-found', 'action-blocked'].includes(problemShape(list.error))
  ) {
    return <NotFoundState onHome={() => window.location.assign('/')} />;
  }

  const rows = list.data ? asChangeRequests(list.data) : undefined;
  const openCount = openTotal.data?.total;
  const allCount = allTotal.data?.total;
  const reset = () => {
    setPage(1);
    setOpen(null);
  };
  /** 조건을 바꾸면 1쪽부터 — 빈 값은 주소에서 뺀다 */
  const change = (values: Record<string, string>) => {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearch(next, { replace: true });
    reset();
    setCollapsed([]);
  };
  const groupKeyOf = (row: ChangeRequest) =>
    grouping === 'status'
      ? row.status
      : grouping === 'acc_id'
        ? (row.acc_id ?? '')
        : (row.apply_kind ?? '');
  const groupName = (key: string) =>
    grouping === 'acc_id'
      ? personLabel(people, key, meId)
      : key || (grouping === 'apply_kind' ? '아직 반영 안 함' : key);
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
        titleDesignId="PG-CHG-01:title"
        title={
          openCount !== undefined && allCount !== undefined
            ? t('chg.list.titleCount', { open: openCount, total: allCount })
            : t('page.changes.title')
        }
        actions={
          canPropose ? (
            <Button
              data-design-id="PG-CHG-01:b-new"
              aria-expanded={picking}
              onClick={() => setPicking(!picking)}
            >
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
      <ListConditionBar
        applying={following || (changed && list.isLoading)}
        label={t('chg.list.find')}
        keyword={{
          value: q,
          onChange: (value) => change({ q: value }),
          designId: 'PG-CHG-01:q',
          placeholder: t('chg.list.q'),
        }}
        filterCount={(status === '열림' ? 0 : 1) + (kind ? 1 : 0) + rules.length}
        open={more}
        onToggle={() => setMore(!more)}
        onClear={() => change({ q: '', status: '', kind: '', by: '', apply: '' })}
        filters={
          <>
            <SelectField
              label={t('chg.col.status')}
              value={status}
              onChange={(event) => change({ status: event.target.value })}
            >
              {CHANGE_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
              <option value={ALL}>모든 상태</option>
            </SelectField>
            <SelectField
              label="대상 기록 종류"
              value={kind ?? ''}
              onChange={(event) => change({ kind: event.target.value })}
            >
              <option value="">모든 종류</option>
              {KINDS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="올린 사람"
              value={author}
              onChange={(event) => change({ by: event.target.value })}
            >
              <option value="">모든 사람</option>
              {[...people.keys()].map((id) => (
                <option key={id} value={id}>
                  {personLabel(people, id, meId)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="반영 종류"
              value={applied ?? ''}
              onChange={(event) => change({ apply: event.target.value })}
            >
              <option value="">모든 반영 종류</option>
              {APPLY_KINDS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </SelectField>
          </>
        }
        tools={
          <>
            <SelectField
              label="묶기"
              value={grouping}
              onChange={(event) => change({ group: event.target.value })}
            >
              {GROUPINGS.map(([value, label]) => (
                <option key={value} value={value}>
                  {value ? `${label}로 묶기` : label}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={t('chg.sort')}
              value={sort}
              onChange={(event) => change({ sort: event.target.value })}
            >
              {SORTS.map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </SelectField>
          </>
        }
      />
      {list.isError ? (
        <ErrorState
          error={list.error}
          title={t('chg.list.failed')}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : null}
      {list.isError ? null : (
        <div data-design-id="PG-CHG-01:t-cr">
          <DataTable
            label={t('chg.list.table')}
            columns={columns}
            rows={rows}
            paging={
              list.data
                ? {
                    page,
                    size,
                    total: list.data.total ?? 0,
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
            groups={
              grouping
                ? {
                    keyOf: groupKeyOf,
                    header: (key) => {
                      const shown = rows?.filter((row) => groupKeyOf(row) === key).length ?? 0;
                      // 쪽이 나뉘면 이 쪽에 보이는 수만 안다
                      const whole = (list.data?.total ?? 0) <= (rows?.length ?? 0);
                      return `${groupName(key)} · ${whole ? '' : '이 쪽 '}${shown}건`;
                    },
                    collapsed,
                    onToggle: (key) =>
                      setCollapsed((old) =>
                        old.includes(key) ? old.filter((one) => one !== key) : [...old, key],
                      ),
                  }
                : undefined
            }
            onRowClick={toggle}
            selectedKey={open ?? undefined}
            expandedRow={(row) =>
              open === row.id ? (
                <div data-design-id="PG-CHG-01:d-sum" className="flex flex-col gap-2">
                  <p>
                    <span className="mr-2 font-semibold text-text-strong">
                      {t('chg.col.reason')}
                    </span>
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
                  {row.status === '반영됨' ? (
                    <div data-design-id="PG-CHG-01:n-flag">
                      <RecheckProgress projectId={projectId} request={row} />
                    </div>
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
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      data-design-id="PG-CHG-01:b-open"
                      to={detailPath(row)}
                      className={OPEN_LINK}
                    >
                      {t('chg.list.open')}
                    </Link>
                    {row.status === '낡음' && canPropose && row.targets[0] ? (
                      <AgainLink projectId={projectId} requestId={row.id} target={row.targets[0]} />
                    ) : null}
                  </div>
                </div>
              ) : null
            }
            emptyText={
              status === '열림'
                ? t('chg.list.emptyOpen')
                : status === '낡음'
                  ? t('chg.list.emptyStale')
                  : t('chg.list.empty')
            }
          />
        </div>
      )}
    </div>
  );
}
