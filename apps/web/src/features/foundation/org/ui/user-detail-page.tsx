import { useAccountRefresh } from '../api/refresh';
import { useQ } from '../../../../shared/api/queries.generated';

import { useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { useOrgPermissions } from '../../../../shared/api/use-org-permissions';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { Icon } from '../../../../shared/ui/icon/icon';
import { ErrorState, NotFoundState } from '../../../../shared/ui/state/state-panel';
import { retireAccount } from '../api/members';
import { STATE_TONE, accountState, kindBadge } from '../model/accounts';
import { accountTitle, isRevoked, type AccountDetail } from '../model/grants';
import { ActivationTab } from './activation-tab';
import { MemberInfoTab, day } from './member-info';
import { RolesTab } from './roles-tab';
import { keepsRequestKey, permission, serverReason, type Permission } from './server-reason';
import { useConditionParams } from '../../../../shared/ui/list-conditions/use-condition-params';

export { maskPhone } from './member-info';

const TABS = ['info', 'roles', 'activation', 'audit'] as const;
type TabId = (typeof TABS)[number];

/** 발급한 계정 — 누르면 그 계정으로 간다. 볼 권한이 없으면 열지 않고 까닭을 보인다 */
function Issuer({ issuerId }: { issuerId: string }) {
  const issuer = useQ('Q-0019-17', { path: { account_id: issuerId } }, { retry: false });
  if (issuer.isError) {
    return <span className="text-text-muted">{t('org.user.issuer.hidden')}</span>;
  }
  if (!issuer.data) {
    return <Skeleton className="h-5 w-32" />;
  }
  return (
    <Link to={`/org/users/${issuerId}`} className="text-text-link underline">
      {accountTitle(issuer.data)}
    </Link>
  );
}

/** 왜 이 계정을 삭제할 수 없는가 — 삭제할 수 있으면 null */
function retireBlocked(account: AccountDetail, canIssue: Permission): string | null {
  if (account.kind === '소유자') {
    return t('org.user.delete.owner');
  }
  if (canIssue === false) {
    return t('org.user.delete.blocked');
  }
  if (canIssue === null) {
    return t('org.users.issue.unknown');
  }
  return null;
}

/**
 * 계정 삭제 — 한 번 묻고 폐기 시각을 남긴다. 기록은 남고 다시 쓸 수 없다(되돌리는 길 없음 — 휴지통에 가지 않는다).
 * 끝나면 사용자 관리로 돌아간다. 삭제 전 패스키 다시 확인은 서버가 결속 입력을 받지 않아 두지 않는다.
 */
function RetireControl({ account, canIssue }: { account: AccountDetail; canIssue: Permission }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const blocked = retireBlocked(account, canIssue);

  const onRetire = async () => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await retireAccount(account.id, requestKey.current);
      requestKey.current = null;
      void navigate('/org/users', { state: { retired: true } });
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      setFailure(serverReason(error, t('org.user.delete.failed')));
      setBusy(false);
    }
  };

  if (asking) {
    return (
      <div
        role="group"
        aria-label={t('org.user.delete')}
        className="flex w-full flex-col gap-2 rounded-card border border-tone-danger-border bg-surface-raised p-3"
      >
        {failure ? (
          <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
            <Icon name="alert" size="sm" />
            {failure}
          </p>
        ) : null}
        <p className="text-text-strong">{t('org.user.delete.ask')}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={() => setAsking(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            busy={busy}
            busyLabel={t('org.issue.busy')}
            onClick={() => void onRetire()}
          >
            {t('org.user.delete')}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <span className="ml-auto flex items-center gap-3">
      {blocked ? (
        <span id="delete-blocked" className="text-md text-text-muted">
          {blocked}
        </span>
      ) : null}
      <Button
        variant="danger"
        disabled={blocked !== null || canIssue !== true}
        aria-describedby={blocked ? 'delete-blocked' : undefined}
        onClick={() => setAsking(true)}
      >
        {t('org.user.delete')}
      </Button>
    </span>
  );
}

/**
 * 사용자 상세 — 한 계정의 구성원 · 역할 · 로그인 수단 · 기록을 탭으로 본다.
 * 감사 탭의 내용은 감사 보기를 가진 쪽이 넣는다(기반 모듈은 업무 모듈을 가져오지 않는다).
 */
export function UserDetailPage({ auditPanel }: { auditPanel?: (accountId: string) => ReactNode }) {
  const { accountId = '' } = useParams();
  const [search, setSearch] = useConditionParams();
  const location = useLocation();
  const issued = (location.state as { issued?: boolean } | null)?.issued === true;
  const refresh = useAccountRefresh(accountId);
  const permissions = useOrgPermissions();
  const account = useQ('Q-0019-17', { path: { account_id: accountId } });
  const asked = search.get('tab');
  const tab: TabId = TABS.find((id) => id === asked) ?? 'info';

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
        title={t('org.user.error')}
        onRetry={() => void account.refetch()}
        retrying={account.isFetching}
      />
    );
  }
  if (!account.data) {
    return (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-8 w-60" />
        <Skeleton className="h-6 w-80" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const data = account.data;
  const state = accountState(data);
  const badge = kindBadge(data.kind);
  const validGrants = data.role_grants.filter((grant) => !isRevoked(grant)).length;
  const onTab = (id: TabId) => {
    const next = new URLSearchParams();
    next.set('tab', id);
    setSearch(next, { replace: true });
  };

  return (
    <>
      <header className="mb-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-text-strong">{accountTitle(data)}</h1>
          {/* 계정 종류 표지는 예외에만 — 기본인 업무 계정에는 붙이지 않는다 */}
          {badge ? <StatusBadge tone="neutral">{t(badge)}</StatusBadge> : null}
          <StatusBadge tone={STATE_TONE[state]}>{t(`org.user.state.${state}`)}</StatusBadge>
          {data.retired_at ? (
            <span className="text-md text-text-muted">
              {t('org.user.deletedAt', { at: day(data.retired_at) })}
            </span>
          ) : (
            <RetireControl account={data} canIssue={permission(permissions, 'P-ACCOUNT-ISSUE')} />
          )}
        </div>
        <p className="flex flex-wrap items-center gap-2 text-md">
          <span className="font-semibold text-text-muted">{t('org.user.issuer')}</span>
          {data.issuer_id ? (
            <Issuer issuerId={data.issuer_id} />
          ) : (
            <span className="text-text-muted">{t('org.user.issuer.none')}</span>
          )}
          {data.issued_at ? <span className="text-text-muted">· {day(data.issued_at)}</span> : null}
        </p>
      </header>
      {issued ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          {t('org.issue.done')}
        </p>
      ) : null}
      <Tabs
        label={t('org.user.tabs')}
        value={tab}
        onChange={onTab}
        items={[
          { id: 'info', label: t('org.user.tab.info') },
          { id: 'roles', label: t('org.user.tab.roles'), count: validGrants },
          { id: 'activation', label: t('org.user.tab.activation') },
          { id: 'audit', label: t('org.user.tab.audit'), hidden: !auditPanel },
        ]}
      >
        {tab === 'info' ? (
          <MemberInfoTab
            account={data}
            canMember={permission(permissions, 'P-MEMBER-WRITE')}
            canTeam={permission(permissions, 'P-TEAM-WRITE')}
            onChanged={refresh}
          />
        ) : null}
        {tab === 'roles' ? (
          <RolesTab
            account={data}
            canGrant={permission(permissions, 'P-GRANT')}
            onChanged={refresh}
            startGiving={search.get('give') === '1'}
            {...(search.get('project') ? { startProject: search.get('project') ?? '' } : {})}
          />
        ) : null}
        {tab === 'activation' ? (
          <ActivationTab
            account={data}
            canLink={permission(permissions, 'P-ACCOUNT-LINK')}
            onChanged={refresh}
          />
        ) : null}
        {tab === 'audit' && auditPanel ? auditPanel(data.id) : null}
      </Tabs>
    </>
  );
}
