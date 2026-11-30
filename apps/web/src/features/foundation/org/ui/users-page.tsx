import { useAccountRefresh } from '../api/refresh';
import { useQ } from '../../../../shared/api/queries.generated';

import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { canDo, useOrgPermissions } from '../../../../shared/api/use-org-permissions';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../../shared/ui/state/state-panel';
import { useSession } from '../../auth';
import {
  STATE_TONE,
  accountLabel,
  accountState,
  kindBadge,
  roleSummary,
  scopeName,
  type AccountRow,
} from '../model/accounts';
import { IssueDialog } from './issue-dialog';

/** 쪽 크기 — 기본 50, 25 · 50 · 100에서 고른다(서버 상한 100) */
const PAGE_SIZES = [25, 50, 100] as const;
type PageSize = (typeof PAGE_SIZES)[number];
const DIALOG = 'issue';

/** 사용자 관리 — 조직의 계정을 줄로 보고, 새 사람에게 계정을 내주러 간다 */
export function UsersPage() {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(50);
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const session = useSession();
  const refresh = useAccountRefresh();
  const permissions = useOrgPermissions();
  const accounts = useQ('Q-0019-03', { query: { page, size } });
  const projects = useQ('Q-0019-08', undefined);
  const canIssue = canDo(permissions, 'P-ACCOUNT-ISSUE');
  const canGrant = canDo(permissions, 'P-GRANT') === true;

  const setDialog = (open: boolean) => {
    const next = new URLSearchParams(search);
    if (open) {
      next.set('dialog', DIALOG);
    } else {
      next.delete('dialog');
    }
    setSearch(next, { replace: !open });
  };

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

  if (accounts.isError && !accounts.data) {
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
              onClick={() => setDialog(true)}
            >
              {t('org.users.issue')}
            </Button>
          </>
        }
      />
      <DataTable
        label={t('org.users.table')}
        columns={columns}
        rows={accounts.data?.items}
        rowKey={(row) => row.id}
        emptyText={t('org.users.empty')}
        paging={
          accounts.data
            ? {
                page,
                size,
                total: accounts.data.total,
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
      {search.get('dialog') === DIALOG && canIssue === true ? (
        <IssueDialog
          onClose={() => setDialog(false)}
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
    </>
  );
}
