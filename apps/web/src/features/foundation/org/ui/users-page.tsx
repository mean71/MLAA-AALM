import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  getOrgAccountsOptions,
  getOrgAccountsQueryKey,
} from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../../shared/ui/state/state-panel';
import { accountLabel, roleSummary, type AccountRow } from '../model/accounts';
import { IssueDialog } from './issue-dialog';

const PAGE_SIZE = 25;
const DIALOG = 'issue';

const COLUMNS: ReadonlyArray<Column<AccountRow>> = [
  {
    key: 'account',
    header: t('org.users.col.account'),
    cell: (row) => (
      <span className="font-semibold text-text-strong">
        <Link to={`/org/users/${row.id}`} className="text-text-link underline">
          {accountLabel(row)}
        </Link>
        {/* 계정 종류 표지는 예외에만 — 기본인 업무 계정에는 붙이지 않는다 */}
        {row.kind === '소유자' ? (
          <span className="ml-2 rounded-sm bg-tone-neutral-bg px-1 text-sm font-medium text-tone-neutral-fg">
            {t('account.kind.owner')}
          </span>
        ) : null}
      </span>
    ),
  },
  {
    key: 'link',
    header: t('org.users.col.link'),
    cell: (row) => (row.linked ? t('org.users.linked') : t('org.users.unlinked')),
  },
  {
    key: 'email',
    header: t('org.users.col.email'),
    cell: (row) =>
      row.email_state === '인증됨'
        ? t('org.users.email.verified')
        : row.email_state === '미인증'
          ? t('org.users.email.unverified')
          : '',
  },
  {
    key: 'roles',
    header: t('org.users.col.roles'),
    cell: (row) => {
      const { shown, more } = roleSummary(row);
      return (
        <span className="flex flex-wrap gap-1">
          {shown.map((text) => (
            <span key={text} className="rounded-sm bg-tone-info-bg px-1 text-md text-tone-info-fg">
              {text}
            </span>
          ))}
          {more > 0 ? <span className="text-md text-text-subtle">+{more}</span> : null}
        </span>
      );
    },
  },
];

/** 사용자 관리 — 조직의 계정을 줄로 보고, 새 사람에게 계정을 내주러 간다 */
export function UsersPage() {
  const [page, setPage] = useState(1);
  const [issued, setIssued] = useState(false);
  const [search, setSearch] = useSearchParams();
  const queryClient = useQueryClient();
  const accounts = useQuery(getOrgAccountsOptions({ query: { page, size: PAGE_SIZE } }));

  const setDialog = (open: boolean) => {
    const next = new URLSearchParams(search);
    if (open) {
      next.set('dialog', DIALOG);
    } else {
      next.delete('dialog');
    }
    setSearch(next, { replace: !open });
  };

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
        onRetry={() => void accounts.refetch()}
        retrying={accounts.isFetching}
      />
    );
  }

  return (
    <>
      <PageHead
        title={t('page.orgUsers.title')}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setIssued(false);
              setDialog(true);
            }}
          >
            {t('org.users.issue')}
          </Button>
        }
      />
      {issued ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          {t('org.issue.done')}
        </p>
      ) : null}
      <DataTable
        label={t('org.users.table')}
        columns={COLUMNS}
        rows={accounts.data?.items}
        rowKey={(row) => row.id}
        emptyText={t('org.users.empty')}
        paging={
          accounts.data
            ? { page, size: PAGE_SIZE, total: accounts.data.total, onPage: setPage }
            : undefined
        }
      />
      {search.get('dialog') === DIALOG ? (
        <IssueDialog
          onClose={() => setDialog(false)}
          onIssued={() => {
            setIssued(true);
            setDialog(false);
            void queryClient.invalidateQueries({ queryKey: getOrgAccountsQueryKey() });
          }}
        />
      ) : null}
    </>
  );
}
