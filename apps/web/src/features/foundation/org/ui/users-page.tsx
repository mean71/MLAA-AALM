import { useAccountRefresh } from '../api/refresh';
import { useQ } from '../../../../shared/api/queries.generated';

import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { canDo, useOrgPermissions } from '../../../../shared/api/use-org-permissions';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../../shared/ui/base/field';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../../shared/ui/state/state-panel';
import { WORK_ACCOUNT_PATH, useSession } from '../../auth';
import {
  STATE_TONE,
  accountLabel,
  accountState,
  kindBadge,
  roleSummary,
  scopeName,
  type AccountRow,
} from '../model/accounts';
import { IssuePanel } from './issue-panel';
import { RoleSettings } from './role-settings';
import { permission } from './server-reason';
import { TeamsView } from './teams-view';
import { useConditionParams } from '../../../../shared/ui/list-conditions/use-condition-params';

/** 쪽 크기 — 기본 50, 25 · 50 · 100에서 고른다(서버 상한 100) */
const PAGE_SIZES = [25, 50, 100] as const;
type PageSize = (typeof PAGE_SIZES)[number];
/** 옆 패널 — 사용자 발급. 주소에 남아 새로 고쳐도 열려 있다 */
const PANEL = 'issue';
/** 보기 — 계정 · 팀 · 권한 설정. 할당 한눈에는 조직 전체의 할당 조회가 없어 숨긴다 */
const VIEWS = ['accounts', 'teams', 'roles', 'grid'] as const;
type View = (typeof VIEWS)[number];
/** 정렬 — 서버가 받는 열만(비우면 서버의 기본 차례) */
const SORTS = [
  ['', 'org.users.sort.default'],
  ['display', 'org.users.sort.name'],
  ['-display', 'org.users.sort.nameDesc'],
  ['linked', 'org.users.sort.unlinkedFirst'],
  ['email_state', 'org.users.sort.unverifiedFirst'],
  ['kind', 'org.users.sort.kind'],
] as const;
type Sort = (typeof SORTS)[number][0];

/** 사용자 관리 — 조직의 계정을 줄로 보고, 새 사람에게 계정을 내주러 간다 */
export function UsersPage() {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(50);
  const [search, setSearch] = useConditionParams();
  const navigate = useNavigate();
  const location = useLocation();
  const retired = (location.state as { retired?: boolean } | null)?.retired === true;
  const session = useSession();
  const refresh = useAccountRefresh();
  const permissions = useOrgPermissions();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('');
  const accounts = useQ('Q-0019-03', {
    query: { page, size, ...(q ? { q } : {}), ...(sort ? { sort } : {}) },
  });
  // 다시 불러오지 못하면 앞에 보던 줄을 그대로 둔다
  const lastAccounts = useRef(accounts.data);
  if (accounts.data) {
    lastAccounts.current = accounts.data;
  }
  const shownAccounts = accounts.data ?? (accounts.isError ? lastAccounts.current : undefined);
  // 팀 수 · 계정 표의 팀 열 — 팀 목록의 지금 소속 줄을 구성원마다 모은다(보관한 팀 · 뺀 소속은 오지 않는다)
  const teamCount = useQ('Q-0019-16', { query: { page: 1, size: 100, sort: 'name' } });
  const teamsOf = new Map<string, string[]>();
  for (const team of teamCount.data?.items ?? []) {
    for (const line of team.memberships) {
      if (!line.left_at) {
        teamsOf.set(line.member_id, [...(teamsOf.get(line.member_id) ?? []), team.name]);
      }
    }
  }
  // 머리의 「연결 없음 n」 — 계정을 한 번에 다 읽을 수 있을 때만 센다(서버 상한 100)
  const allAccounts = useQ('Q-0019-03', { query: { page: 1, size: 100 } });
  const unlinked =
    allAccounts.data && allAccounts.data.total <= allAccounts.data.items.length
      ? allAccounts.data.items.filter((row) => !row.linked).length
      : undefined;
  // 소유자 계정으로 보고 있고 내 구성원에 이어진 업무 계정이 없으면 「내 업무 계정 만들기」로 가는 길을 보인다
  const me = session.me;
  const needsWorkAccount =
    me?.kind === '소유자' &&
    !!allAccounts.data &&
    allAccounts.data.total <= allAccounts.data.items.length &&
    !allAccounts.data.items.some(
      (row) => row.kind === '작업' && row.linked && row.member_id === me.mem_id,
    );
  const projects = useQ('Q-0019-08', undefined);
  const canIssue = canDo(permissions, 'P-ACCOUNT-ISSUE');
  const canGrant = canDo(permissions, 'P-GRANT') === true;
  const canTeam = permission(permissions, 'P-TEAM-WRITE');
  const askedView = search.get('view');
  const view: View = VIEWS.find((id) => id === askedView && id !== 'grid') ?? 'accounts';

  const onView = (next: View) => {
    const params = new URLSearchParams(search);
    if (next === 'accounts') {
      params.delete('view');
    } else {
      params.set('view', next);
    }
    setSearch(params, { replace: true });
  };

  const onFind = (event: FormEvent) => {
    event.preventDefault();
    setQ(typed.trim());
    setPage(1);
  };

  const setPanel = (open: boolean) => {
    const next = new URLSearchParams(search);
    if (open) {
      next.set('panel', PANEL);
    } else {
      next.delete('panel');
    }
    setSearch(next, { replace: !open });
  };
  const issuing = search.get('panel') === PANEL && canIssue === true;

  const scopeText = (scope: { scope_kind: string; scope_project_id?: string }) =>
    scopeName(scope, projects.data?.items, t('org.issue.scope.org'), t('org.grant.scope.project'));

  const columns: ReadonlyArray<Column<AccountRow>> = [
    {
      key: 'account',
      header: t('org.users.col.account'),
      cell: (row) => {
        const badge = kindBadge(row.kind);
        return (
          <span className="flex flex-wrap items-center gap-2">
            <Link to={`/org/users/${row.id}`} className="font-semibold text-text-link underline">
              {accountLabel(row)}
            </Link>
            {/* 계정 종류 표지는 예외에만 — 기본인 업무 계정에는 붙이지 않는다 */}
            {badge ? <StatusBadge tone="neutral">{t(badge)}</StatusBadge> : null}
          </span>
        );
      },
    },
    {
      key: 'member',
      header: t('org.users.col.member'),
      cell: (row) =>
        row.linked && row.member_name ? (
          row.member_name
        ) : (
          <span className="text-text-muted">{t('org.users.unlinked')}</span>
        ),
    },
    {
      key: 'team',
      header: t('org.users.col.team'),
      cell: (row) => {
        const names = row.member_id ? teamsOf.get(row.member_id) : undefined;
        return names?.length ? (
          names.join(' · ')
        ) : (
          <span className="text-text-muted">{t('org.users.team.none')}</span>
        );
      },
    },
    {
      key: 'roles',
      header: t('org.users.col.roles'),
      cell: (row) => {
        const { shown, more } = roleSummary(row, scopeText);
        return (
          <span className="flex flex-wrap gap-1">
            {shown.map((text) => (
              <StatusBadge key={text} tone="info">
                {text}
              </StatusBadge>
            ))}
            {more > 0 ? (
              <span className="text-md text-text-muted">
                {t('org.users.more', { count: more })}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'email',
      header: t('org.users.col.email'),
      cell: (row) =>
        row.email_state === '인증됨'
          ? t('org.users.email.verified')
          : row.email_state === '미인증'
            ? t('org.users.email.unverified')
            : t('org.users.email.none'),
    },
    {
      key: 'state',
      header: t('org.users.col.state'),
      cell: (row) => {
        const state = accountState(row);
        return <StatusBadge tone={STATE_TONE[state]}>{t(`org.user.state.${state}`)}</StatusBadge>;
      },
    },
    {
      key: 'actions',
      header: t('org.users.col.actions'),
      cell: (row) =>
        // 권한 주기가 있고, 자기 계정이 아니고, 업무 계정일 때만 — 그 계정의 역할 탭에서 역할 주기를 연다
        canGrant && row.kind === '작업' && row.id !== session.me?.id ? (
          <Button
            variant="text"
            aria-label={t('org.users.grant.of', { name: accountLabel(row) })}
            onClick={() => void navigate(`/org/users/${row.id}?tab=roles&give=1`)}
          >
            {t('org.users.grant')}
          </Button>
        ) : null,
    },
  ];

  if (accounts.isError && !shownAccounts) {
    // 볼 수 없으면 이 주소 그대로 없음 화면 — 있다는 것을 드러내지 않는다
    if (accounts.error instanceof HttpError) {
      const shape = problemShape(accounts.error);
      if (shape === 'not-found' || shape === 'action-blocked') {
        return <NotFoundState onHome={() => window.location.assign('/')} />;
      }
    }
    return (
      <ErrorState
        error={accounts.error}
        title={t('org.users.error')}
        onRetry={() => void accounts.refetch()}
        retrying={accounts.isFetching}
      />
    );
  }

  const issueBlocked =
    canIssue === false
      ? t('org.users.issue.blocked')
      : permissions.isError
        ? t('org.users.issue.unknown')
        : null;

  const counts = [
    shownAccounts
      ? t(q ? 'org.users.count.found' : 'org.users.count.accounts', {
          count: shownAccounts.total,
        })
      : null,
    !q && unlinked !== undefined ? t('org.users.count.unlinked', { count: unlinked }) : null,
    teamCount.data ? t('org.users.count.teams', { count: teamCount.data.total }) : null,
  ].filter(Boolean);

  return (
    <>
      <PageHead
        title={t('page.orgUsers.title')}
        actions={
          <>
            {issueBlocked ? (
              <span id="issue-blocked" className="text-md text-text-muted">
                {issueBlocked}
              </span>
            ) : null}
            <Button
              variant="primary"
              disabled={canIssue !== true}
              aria-describedby={issueBlocked ? 'issue-blocked' : undefined}
              aria-expanded={issuing}
              onClick={() => setPanel(true)}
            >
              {t('org.users.issue')}
            </Button>
          </>
        }
      />
      {counts.length ? <p className="mb-3 text-md text-text-muted">{counts.join(' · ')}</p> : null}
      {needsWorkAccount ? (
        <p className="mb-3 text-md text-text-default">
          {t('org.users.workAccount.guide')}{' '}
          <Link to={WORK_ACCOUNT_PATH} className="rounded-sm text-text-link underline">
            {t('org.users.workAccount.link')}
          </Link>
        </p>
      ) : null}
      {retired ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          {t('org.user.delete.done')}
        </p>
      ) : null}
      <div className="body-split">
        <div className="split-pair">
          <div className="min-w-0">
            <Tabs
              label={t('org.users.view')}
              value={view}
              onChange={onView}
              items={[
                { id: 'accounts', label: t('org.users.view.accounts') },
                { id: 'teams', label: t('org.users.view.teams') },
                { id: 'roles', label: t('org.users.view.roles') },
                { id: 'grid', label: t('org.users.view.grid'), hidden: true },
              ]}
            >
              {view === 'teams' ? (
                <TeamsView canWrite={canTeam} onChanged={refresh} />
              ) : view === 'roles' ? (
                <RoleSettings
                  canWrite={canDo(permissions, 'P-ROLE-WRITE') === true}
                  canApprover={canDo(permissions, 'P-APPROVER-GRANT') === true}
                  canGrant={canGrant}
                />
              ) : (
                <>
                  <form
                    role="search"
                    aria-label={t('org.users.find')}
                    className="mb-3 flex flex-wrap items-end gap-3"
                    onSubmit={onFind}
                  >
                    <TextField
                      label={t('org.users.find.q')}
                      type="search"
                      maxLength={200}
                      value={typed}
                      onChange={(event) => setTyped(event.target.value)}
                    />
                    <Button type="submit">{t('org.users.find.submit')}</Button>
                    <SelectField
                      label={t('org.users.sort')}
                      value={sort}
                      onChange={(event) => {
                        setSort(SORTS.find(([value]) => value === event.target.value)?.[0] ?? '');
                        setPage(1);
                      }}
                    >
                      {SORTS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {t(label)}
                        </option>
                      ))}
                    </SelectField>
                  </form>
                  {accounts.isError && shownAccounts ? (
                    <p
                      role="alert"
                      className="mb-3 flex flex-wrap items-center gap-2 text-tone-danger-fg"
                    >
                      {t('org.users.reloadFailed')}
                      <Button
                        onClick={() => void accounts.refetch()}
                        busy={accounts.isFetching}
                        busyLabel={t('common.loading')}
                      >
                        {t('common.retry')}
                      </Button>
                    </p>
                  ) : null}
                  <DataTable
                    label={t('org.users.table')}
                    columns={columns}
                    rows={shownAccounts?.items}
                    rowKey={(row) => row.id}
                    emptyText={t('org.users.empty')}
                    paging={
                      shownAccounts
                        ? {
                            page,
                            size,
                            total: shownAccounts.total,
                            onPage: setPage,
                            sizes: PAGE_SIZES,
                            onSize: (next) => {
                              setSize(PAGE_SIZES.find((item) => item === next) ?? 50);
                              setPage(1);
                            },
                          }
                        : undefined
                    }
                  />
                </>
              )}
            </Tabs>
          </div>
          {issuing ? (
            <IssuePanel
              onClose={() => setPanel(false)}
              onIssued={(accountId) => {
                void refresh();
                // 발급하면 새 계정의 활성화 코드 · 로그인 수단 탭으로 간다
                void navigate(`/org/users/${accountId}?tab=activation`, {
                  replace: true,
                  state: { issued: true },
                });
              }}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
