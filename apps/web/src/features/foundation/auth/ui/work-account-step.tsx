import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { HttpError } from '../../../../shared/api/http-error';
import { useQ } from '../../../../shared/api/queries.generated';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge, type StatusTone } from '../../../../shared/ui/base/status-badge';
import { Icon } from '../../../../shared/ui/icon/icon';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { useLogout } from '../api/use-auth';
import { issueWorkAccount, linkWorkAccount, reissueWorkAccountCode } from '../api/work-account';
import type { Me } from '../model/session';
import {
  activationPath,
  baseRoleId,
  myWorkAccount,
  openCodeId,
  passkeyRegistered,
  resumable,
  unlinkedWorkAccounts,
  workAccountState,
  type WorkAccountState,
} from '../model/work-account';
import { SignupSteps } from './signup-steps';

const STATE_TONE: Record<WorkAccountState, StatusTone> = {
  none: 'neutral',
  unlinked: 'warning',
  'no-passkey': 'progress',
  ready: 'success',
};

const STATE_TEXT = {
  none: 'signup.work.state.none',
  unlinked: 'signup.work.state.unlinked',
  'no-passkey': 'signup.work.state.noPasskey',
  ready: 'signup.work.state.ready',
} as const;

/** 서버가 알려 준 까닭이 있으면 그 글을, 없으면 넘겨받은 글을 보인다 */
function failureText(error: unknown, fallback: string): string {
  return error instanceof HttpError && error.detail ? `${fallback} — ${error.detail}` : fallback;
}

/**
 * ⑤ 내 업무 계정 만들기 — 소유자 계정으로 로그인한 직후의 단계.
 * 사용자 발급과 같은 연산으로 내 업무 계정을 발급해(조직 구성원 역할 + 따로 켠 「프로젝트 만들기」) 내 구성원에 잇고,
 * 소유자 계정에서 로그아웃한 뒤 첫 접속 화면에서 그 계정의 패스키를 따로 등록한다.
 * 확인 코드는 이 화면의 메모리에만 있다 — 잃으면(새로 고침) 패스키 등록 단추가 새 코드를 받아 넘긴다.
 * 발급과 연결은 따로 가는 요청이다: 발급만 되고 끊겼으면, 다시 들어올 때 서버에서 내가 발급한 연결 안 된 계정을
 * 찾아 새로 만들지 않고 그 계정의 연결부터 이어 간다.
 */
export function WorkAccountStep({ me, onLoggedOut }: { me: Me; onLoggedOut: () => void }) {
  const navigate = useNavigate();
  const { logout } = useLogout();
  const accounts = useQ('Q-0019-03', { query: { page: 1, size: 100 } });
  const roles = useQ('Q-0019-13', undefined);
  const linkedId = myWorkAccount(accounts.data, me.mem_id);
  const codes = useQ(
    'Q-0019-05',
    { path: { account_id: linkedId ?? '' } },
    { enabled: !!linkedId },
  );

  // 발급은 됐고 연결이 안 된 계정 — 가장 최근 것 하나만 들여다보고, 내가 이 단계에서 만든 것일 때만 이어 간다
  const unlinked = linkedId ? [] : unlinkedWorkAccounts(accounts.data);
  const candidateId = unlinked[0] ?? null;
  const candidate = useQ(
    'Q-0019-17',
    { path: { account_id: candidateId ?? '' } },
    { enabled: !!candidateId },
  );
  const foundId = candidateId && resumable(candidate.data, me.id) ? candidateId : null;

  // 방금 발급한 계정 · 방금 받은 확인 코드 — 이 화면이 떠 있는 동안만 기억한다
  const [issuedId, setPendingId] = useState<string | null>(null);
  const pendingId = issuedId ?? foundId;
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState<'make' | 'passkey' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [made, setMade] = useState(false);
  // 요청 번호 — 끊겨서 다시 누를 때 같은 값을 보내 계정이 두 번 생기지 않게 한다
  const requestKey = useRef<string | null>(null);

  const queries = [accounts, roles];
  const failed = queries.find((query) => query.isError);
  if (failed) {
    return (
      <Frame>
        <ErrorState
          error={failed.error}
          onRetry={() => queries.forEach((query) => void query.refetch())}
          retrying={queries.some((query) => query.isFetching)}
        />
      </Frame>
    );
  }
  if (
    !accounts.data ||
    !roles.data ||
    (linkedId && !codes.data && !codes.isError) ||
    (candidateId && !candidate.data && !candidate.isError)
  ) {
    return (
      <Frame>
        <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </Frame>
    );
  }

  const state = workAccountState({
    linkedAccountId: linkedId,
    pendingAccountId: pendingId,
    registered: passkeyRegistered(codes.data),
  });
  const base = baseRoleId(roles.data);
  // 이어 가는 계정 말고도 연결 안 된 업무 계정이 있으면 건드리지 않고 사용자 관리로 안내한다
  const others = unlinked.filter((id) => id !== pendingId).length;

  const onMake = async () => {
    if (!me.mem_id || !base) {
      setFailure(t('signup.work.make.failed'));
      return;
    }
    setBusy('make');
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    let accountId = pendingId;
    try {
      accountId ??= await issueWorkAccount(base, requestKey.current);
      setPendingId(accountId);
      setCode(await linkWorkAccount(accountId, me.mem_id, requestKey.current));
      setPendingId(null);
      setMade(true);
      await accounts.refetch();
    } catch (error) {
      // 응답을 받았으면 다음 시도는 새 요청이다. 끊겼으면 같은 번호로 다시 보낸다
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      setFailure(
        failureText(error, t(accountId ? 'signup.work.link.failed' : 'signup.work.make.failed')),
      );
    } finally {
      setBusy(null);
    }
  };

  const onPasskey = async () => {
    if (!linkedId) {
      setFailure(t('signup.work.passkey.needAccount'));
      return;
    }
    setBusy('passkey');
    setFailure(null);
    try {
      // 확인 코드를 잃었으면(새로 고침 · 다시 로그인) 새 코드를 받는다 — 앞 코드는 못 쓰게 된다
      let handoff = code;
      if (!handoff) {
        const open = openCodeId(codes.data);
        if (!open) {
          setFailure(t('signup.work.passkey.failed'));
          return;
        }
        handoff = await reissueWorkAccountCode(open);
        setCode(handoff);
      }
      // 소유자 계정에서 로그아웃해야 업무 계정의 첫 접속을 할 수 있다 — 끝내지 못하면 아무것도 바뀌지 않는다
      if (!(await logout())) {
        setFailure(t('signup.work.passkey.failed'));
        return;
      }
      await navigate(activationPath(handoff), { replace: true });
      // 로그아웃을 배치 틀이 알게 한다 — 내 계정을 다시 읽어 「로그인하지 않음」이 되면 첫 접속 화면이 열린다
      onLoggedOut();
    } catch (error) {
      setFailure(failureText(error, t('signup.work.passkey.failed')));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Frame>
      <p data-design-id="PG-AUTH-02-D3:d-two" className="text-md leading-body text-text-muted">
        {t('signup.work.two')}
      </p>
      {failure ? (
        <p role="alert" className="flex items-center gap-2 text-lg text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {failure}
        </p>
      ) : null}
      {made && !failure ? (
        <p role="status" className="text-lg text-text-default">
          {t('signup.work.made')}
        </p>
      ) : null}
      <dl className="flex flex-col gap-3 rounded-md border border-surface-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-lg font-semibold text-text-strong">{t('signup.work.owner')}</dt>
          <dd data-design-id="PG-AUTH-02-D3:d-owner">
            <StatusBadge tone="success">
              {t('signup.work.owner.state', { org: me.org_name ?? '' })}
            </StatusBadge>
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-lg font-semibold text-text-strong">{t('signup.work.account')}</dt>
          <dd data-design-id="PG-AUTH-02-D3:d-work">
            <StatusBadge tone={STATE_TONE[state]}>{t(STATE_TEXT[state])}</StatusBadge>
          </dd>
        </div>
      </dl>
      {state === 'none' ? (
        <p className="text-md text-text-muted">{t('signup.work.empty')}</p>
      ) : null}
      {state === 'unlinked' && !failure ? (
        <p role="status" className="text-md text-text-default">
          {t('signup.work.resume')}
        </p>
      ) : null}
      {others > 0 ? (
        <p className="text-md text-text-muted">
          {t('signup.work.others', { count: others })}{' '}
          <Link to="/org/users" className="rounded-sm text-text-link underline">
            {t('signup.work.others.link')}
          </Link>
        </p>
      ) : null}
      {state === 'none' || state === 'unlinked' ? (
        <Button
          data-design-id="PG-AUTH-02-D3:b-make"
          variant="primary"
          block
          busy={busy === 'make'}
          busyLabel={t('signup.work.make.busy')}
          onClick={() => void onMake()}
        >
          {t(state === 'unlinked' ? 'signup.work.relink' : 'signup.work.make')}
        </Button>
      ) : null}
      {state === 'no-passkey' ? (
        <>
          <p
            data-design-id="PG-AUTH-02-D3:d-pk-info"
            className="text-md leading-body text-text-muted"
          >
            {t('signup.work.passkey.info')}
          </p>
          <Button
            data-design-id="PG-AUTH-02-D3:b-pk"
            variant="primary"
            block
            busy={busy === 'passkey'}
            busyLabel={t('signup.work.passkey.busy')}
            onClick={() => void onPasskey()}
          >
            {t('signup.work.passkey')}
          </Button>
        </>
      ) : null}
      <p data-design-id="PG-AUTH-02-D3:d-after" className="text-md leading-body text-text-muted">
        {t('signup.work.after')}
      </p>
      {state !== 'ready' ? (
        <Button variant="text" onClick={() => void navigate('/')}>
          {t('signup.work.later')}
        </Button>
      ) : null}
      {state === 'ready' ? (
        <Button
          data-design-id="PG-AUTH-02-D3:b-project"
          variant="primary"
          block
          onClick={() => void navigate('/')}
        >
          {t('signup.work.project')}
        </Button>
      ) : null}
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <section className="flex w-full max-w-(--mlaa-size-auth-form-wide) flex-col gap-4">
      <h1 data-design-id="PG-AUTH-02-D3:title" className="text-2xl font-bold text-text-strong">
        {t('signup.work.title')}
      </h1>
      <SignupSteps current={5} designId="PG-AUTH-02-D3:d-steps" />
      {children}
    </section>
  );
}
