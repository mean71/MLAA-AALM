import { useAccountRefresh } from '../api/refresh';
import { useQ } from '../../../../shared/api/queries.generated';

import type { ReactNode } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t } from '../../../../shared/i18n/t';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState, NotFoundState } from '../../../../shared/ui/state/state-panel';
import { STATE_TONE, accountState, kindBadge } from '../model/accounts';
import { accountTitle, isRevoked, type AccountDetail } from '../model/grants';
import { RolesTab } from './roles-tab';

const TABS = ['info', 'roles', 'activation', 'audit'] as const;
type TabId = (typeof TABS)[number];

function day(value: string | undefined): string {
  return value ? new Date(value).toLocaleDateString('ko-KR') : t('org.info.none');
}

/** 휴대폰 번호는 가운데를 가려 보인다 — 앞 셋과 끝 넷만 */
export function maskPhone(phone: string): string {
  if (phone.length <= 7) {
    return '*'.repeat(phone.length);
  }
  return phone.slice(0, 3) + '*'.repeat(phone.length - 7) + phone.slice(-4);
}

/** 이름 · 값 한 줄 */
function Item({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 tablet:grid-cols-4">
      <dt className="text-md font-semibold text-text-muted">{name}</dt>
      <dd className="text-text-strong tablet:col-span-3">{children}</dd>
    </div>
  );
}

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

/** 사용자 정보 — 구성원 이름 · 이메일 · 휴대폰과 팀 소속. 이 판에서는 읽기만 한다 */
function InfoTab({ account }: { account: AccountDetail }) {
  if (!account.linked) {
    return <p className="py-8 text-center text-text-muted">{t('org.info.noMember')}</p>;
  }
  const teams = (account.team_memberships ?? []).filter((team) => !team.left_at);
  return (
    <div className="flex flex-col gap-4">
      <section
        aria-label={t('org.user.tab.info')}
        className="rounded-card border border-surface-border bg-surface-raised p-4"
      >
        <dl className="flex flex-col gap-3">
          <Item name={t('org.info.name')}>{account.member_name ?? t('org.info.none')}</Item>
          <Item name={t('org.info.email')}>{account.email ?? t('org.info.none')}</Item>
          <Item name={t('org.info.phone')}>
            {account.phone ? maskPhone(account.phone) : t('org.info.none')}
          </Item>
          <Item name={t('org.info.emailSource')}>
            {account.email_state === '인증됨'
              ? t('org.info.verified', { at: day(account.email_verified_at) })
              : t('org.info.unverified')}
          </Item>
        </dl>
      </section>
      <section aria-label={t('org.info.teams')} className="flex flex-col gap-2">
        <h2 className="text-lg font-bold text-text-strong">{t('org.info.teams')}</h2>
        <DataTable
          label={t('org.info.teamsTable')}
          columns={[
            {
              key: 'team',
              header: t('org.info.team'),
              cell: (team) => team.team_name ?? t('org.info.none'),
            },
            { key: 'joined', header: t('org.info.joined'), cell: (team) => day(team.joined_at) },
          ]}
          rows={teams}
          rowKey={(team) => team.id}
          emptyText={t('org.info.teamsEmpty')}
        />
      </section>
    </div>
  );
}

/** 활성화 코드 · 로그인 수단 — 지금 연결 상태. 코드 목록과 로그인 수단은 아직 읽을 수 없다 */
function ActivationTab({ account }: { account: AccountDetail }) {
  const state = accountState(account);
  return (
    <section
      aria-label={t('org.link.title')}
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h2 className="text-lg font-bold text-text-strong">{t('org.link.title')}</h2>
      <dl className="flex flex-col gap-3">
        <Item name={t('org.link.state')}>
          {account.linked && account.member_name
            ? t('org.link.linked', { name: account.member_name })
            : t('org.link.none')}
        </Item>
      </dl>
      {state === 'pending' ? (
        <p className="text-md text-text-muted">{t('org.link.pending')}</p>
      ) : null}
      <p className="text-md text-text-muted">{t('org.link.later')}</p>
    </section>
  );
}

/**
 * 사용자 상세 — 한 계정의 구성원 · 역할 · 로그인 수단 · 기록을 탭으로 본다.
 * 감사 탭의 내용은 감사 보기를 가진 쪽이 넣는다(기반 모듈은 업무 모듈을 가져오지 않는다).
 */
export function UserDetailPage({ auditPanel }: { auditPanel?: (accountId: string) => ReactNode }) {
  const { accountId = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const location = useLocation();
  const issued = (location.state as { issued?: boolean } | null)?.issued === true;
  const refresh = useAccountRefresh(accountId);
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
        </div>
        <p className="flex flex-wrap items-center gap-2 text-md">
          <span className="font-semibold text-text-muted">{t('org.user.issuer')}</span>
          {data.issuer_id ? (
            <Issuer issuerId={data.issuer_id} />
          ) : (
            <span className="text-text-muted">{t('org.user.issuer.none')}</span>
          )}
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
        {tab === 'info' ? <InfoTab account={data} /> : null}
        {tab === 'roles' ? (
          <RolesTab account={data} onChanged={refresh} startGiving={search.get('give') === '1'} />
        ) : null}
        {tab === 'activation' ? <ActivationTab account={data} /> : null}
        {tab === 'audit' && auditPanel ? auditPanel(data.id) : null}
      </Tabs>
    </>
  );
}
