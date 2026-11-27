import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  getOrgAccountsAccountIdOptions,
  getOrgAccountsAccountIdQueryKey,
  getOrgAccountsQueryKey,
  getOrgRolesOptions,
  getProjectsOptions,
} from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField } from '../../../../shared/ui/base/select-field';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../../shared/ui/icon/icon';
import { ErrorState, NotFoundState } from '../../../../shared/ui/state/state-panel';
import { useSession } from '../../auth';
import { roleOptions } from '../model/accounts';
import {
  accountState,
  accountTitle,
  grantBlockedReason,
  grantRole,
  isRevoked,
  revokeGrant,
  shownGrants,
  type AccountDetail,
  type GrantLine,
} from '../model/grants';

const STATE_TONE = {
  active: 'bg-tone-success-bg text-tone-success-fg',
  pending: 'bg-tone-warning-bg text-tone-warning-fg',
  unlinked: 'bg-tone-neutral-bg text-tone-neutral-fg',
  deleted: 'bg-tone-neutral-bg text-tone-neutral-fg',
} as const;

function failureText(error: unknown, forbidden: string, failed: string): string {
  return error instanceof HttpError && problemShape(error) === 'action-blocked'
    ? forbidden
    : failed;
}

/** 역할 주기 카드 — 표 위에 펼친다. 범위 종류는 역할에서 오고, 프로젝트 범위의 역할이면 프로젝트를 고른다 */
function GrantCard({
  account,
  onClose,
  onGranted,
}: {
  account: AccountDetail;
  onClose: () => void;
  onGranted: () => void;
}) {
  const roles = useQuery(getOrgRolesOptions());
  const projects = useQuery(getProjectsOptions());
  const options = roleOptions(roles.data);
  const [roleId, setRoleId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [errors, setErrors] = useState<{ role?: string; scope?: string }>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const role = options.find((option) => option.id === roleId);
  // 범위를 알려 주지 않는 역할이면 주는 사람이 고른다 — 프로젝트를 비우면 조직 전체
  const needsProject = role?.scope === '프로젝트';
  const showsProject = role !== undefined && role.scope !== '조직';

  const onSave = async () => {
    const next = {
      role: role ? undefined : t('org.issue.role.required'),
      scope: needsProject && projectId === '' ? t('org.issue.scope.required') : undefined,
    };
    setErrors(next);
    if (!role || next.scope) {
      return;
    }
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await grantRole(account.id, role, projectId || null, requestKey.current);
      onGranted();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      setFailure(failureText(error, t('org.grant.forbidden'), t('org.grant.failed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label={t('org.grant.give')}
      className="mb-3 flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h3 className="text-lg font-bold text-text-strong">{t('org.grant.give')}</h3>
      {failure ? (
        <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {failure}
        </p>
      ) : null}
      <div className="grid gap-3 tablet:grid-cols-2">
        <SelectField
          label={t('org.issue.role')}
          value={roleId}
          error={errors.role}
          onChange={(event) => {
            setRoleId(event.target.value);
            setProjectId('');
            setErrors({});
          }}
        >
          <option value="">{t('org.issue.role.pick')}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </SelectField>
        {showsProject ? (
          <SelectField
            label={t('org.issue.scope')}
            value={projectId}
            error={errors.scope}
            onChange={(event) => {
              setProjectId(event.target.value);
              setErrors({});
            }}
          >
            <option value="">
              {needsProject ? t('org.issue.scope.pick') : t('org.issue.scope.org')}
            </option>
            {(projects.data?.items ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </SelectField>
        ) : role ? (
          <div className="flex flex-col gap-1">
            <span className="text-md font-semibold text-text-strong">{t('org.issue.scope')}</span>
            <span className="flex h-10 items-center text-text-strong">
              {t('org.issue.scope.org')}
            </span>
          </div>
        ) : null}
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="primary"
          busy={busy}
          busyLabel={t('org.issue.busy')}
          onClick={() => void onSave()}
        >
          {t('org.grant.save')}
        </Button>
      </div>
    </section>
  );
}

/** 역할 탭 — 이 계정이 어디서 무슨 역할을 받았는지 보고, 주고, 회수한다 */
function RolesTab({ account, onChanged }: { account: AccountDetail; onChanged: () => void }) {
  const session = useSession();
  const projects = useQuery(getProjectsOptions());
  const [giving, setGiving] = useState(false);
  const [withRevoked, setWithRevoked] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const requestKey = useRef<string | null>(null);
  const blocked = grantBlockedReason(account, session.me?.id);

  const scopeText = (grant: GrantLine) =>
    grant.scope_kind === '프로젝트'
      ? ((projects.data?.items ?? []).find((project) => project.id === grant.scope_project_id)
          ?.name ?? t('org.grant.scope.project'))
      : t('org.issue.scope.org');

  const onRevoke = async (grantId: string) => {
    setBusy(true);
    setNotice(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await revokeGrant(grantId, requestKey.current);
      requestKey.current = null;
      setAsking(null);
      setNotice({ tone: 'ok', text: t('org.grant.revoke.done') });
      onChanged();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      setNotice({
        tone: 'bad',
        text: failureText(error, t('org.grant.revoke.forbidden'), t('org.grant.revoke.failed')),
      });
    } finally {
      setBusy(false);
    }
  };

  const columns: ReadonlyArray<Column<GrantLine>> = [
    {
      key: 'role',
      header: t('org.issue.role'),
      cell: (grant) => (
        <span className="font-semibold text-text-strong">{grant.role_name ?? ''}</span>
      ),
    },
    { key: 'scope', header: t('org.issue.scope'), cell: scopeText },
    {
      key: 'state',
      header: t('org.grant.col.state'),
      cell: (grant) => (isRevoked(grant) ? t('org.grant.state.revoked') : t('org.grant.state.on')),
    },
    {
      key: 'actions',
      header: t('org.grant.col.actions'),
      cell: (grant) =>
        isRevoked(grant) ? null : asking === grant.id ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-md text-text-strong">{t('org.grant.revoke.ask')}</span>
            <Button
              variant="danger"
              busy={busy}
              busyLabel={t('org.issue.busy')}
              onClick={() => void onRevoke(grant.id)}
            >
              {t('org.grant.revoke')}
            </Button>
            <Button onClick={() => setAsking(null)}>{t('common.cancel')}</Button>
          </span>
        ) : (
          <Button
            aria-label={t('org.grant.revoke.of', { role: grant.role_name ?? '' })}
            onClick={() => {
              setNotice(null);
              setAsking(grant.id);
            }}
          >
            {t('org.grant.revoke')}
          </Button>
        ),
    },
  ];

  return (
    <section aria-label={t('org.user.tab.roles')}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-md text-text-strong">
          <input
            type="checkbox"
            className="checkbox"
            checked={withRevoked}
            onChange={(event) => setWithRevoked(event.target.checked)}
          />
          {t('org.grant.showRevoked')}
        </label>
        <div className="ml-auto flex items-center gap-3">
          {blocked ? (
            <span className="text-md text-text-subtle">{t(`org.grant.blocked.${blocked}`)}</span>
          ) : null}
          <Button
            variant="primary"
            disabled={blocked !== null || giving}
            onClick={() => {
              setNotice(null);
              setGiving(true);
            }}
          >
            {t('org.grant.give')}
          </Button>
        </div>
      </div>
      {notice ? (
        <p
          role={notice.tone === 'ok' ? 'status' : 'alert'}
          className={
            notice.tone === 'ok' ? 'mb-3 text-tone-success-fg' : 'mb-3 text-tone-danger-fg'
          }
        >
          {notice.text}
        </p>
      ) : null}
      {giving ? (
        <GrantCard
          account={account}
          onClose={() => setGiving(false)}
          onGranted={() => {
            setGiving(false);
            setNotice({ tone: 'ok', text: t('org.grant.done') });
            onChanged();
          }}
        />
      ) : null}
      <DataTable
        label={t('org.grant.table')}
        columns={columns}
        rows={shownGrants(account, withRevoked)}
        rowKey={(grant) => grant.id}
        emptyText={t('org.grant.empty')}
      />
    </section>
  );
}

/** 사용자 상세 — 한 계정의 구성원 · 역할을 본다. 지금은 역할 탭만 있다 */
export function UserDetailPage() {
  const { accountId = '' } = useParams();
  const queryClient = useQueryClient();
  const options = { path: { account_id: accountId } };
  const account = useQuery(getOrgAccountsAccountIdOptions(options));

  if (account.isError && !account.data) {
    if (account.error instanceof HttpError) {
      const shape = problemShape(account.error);
      if (shape === 'not-found' || shape === 'action-blocked') {
        return <NotFoundState onHome={() => window.location.assign('/')} />;
      }
    }
    return (
      <ErrorState
        error={account.error}
        onRetry={() => void account.refetch()}
        retrying={account.isFetching}
      />
    );
  }
  if (!account.data) {
    return (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-8 w-60" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const data = account.data;
  const state = accountState(data);
  return (
    <>
      <Link to="/org/users" className="text-md text-text-link underline">
        {t('page.orgUsers.title')}
      </Link>
      <header className="mt-2 mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-text-strong">{accountTitle(data)}</h1>
        {/* 계정 종류 표지는 예외에만 — 기본인 업무 계정에는 붙이지 않는다 */}
        {data.kind === '소유자' ? (
          <span className="rounded-sm bg-tone-neutral-bg px-1 text-sm font-medium text-tone-neutral-fg">
            {t('account.kind.owner')}
          </span>
        ) : null}
        <span className={`rounded-sm px-2 text-md font-medium ${STATE_TONE[state]}`}>
          {t(`org.user.state.${state}`)}
        </span>
      </header>
      <div
        role="tablist"
        aria-label={t('org.user.tabs')}
        className="mb-4 flex border-b border-surface-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected="true"
          className="border-b-2 border-brand-primary px-3 py-2 text-lg font-semibold text-text-strong"
        >
          {t('org.user.tab.roles')}
        </button>
      </div>
      <RolesTab
        account={data}
        onChanged={() => {
          void queryClient.invalidateQueries({
            queryKey: getOrgAccountsAccountIdQueryKey(options),
          });
          void queryClient.invalidateQueries({ queryKey: getOrgAccountsQueryKey() });
        }}
      />
    </>
  );
}
