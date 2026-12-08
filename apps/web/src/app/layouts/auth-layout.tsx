import { Navigate, Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { useLogout, useSession } from '../../features/foundation/auth';
import { Button } from '../../shared/ui/base/button';
import { SERVICE_LINE } from '../../features/foundation/public';
import { t } from '../../shared/i18n/t';
import { DevMailLink } from '../dev-tools/dev-mail-link';
import { decideRoute, nextPath, routeAccess, staysOnPreAuth } from '../router/guard';
import { PublicFoot } from './public-layout';
import { PublicHead } from './public-head';

/**
 * 배치 틀 — 로그인 전(상단 바 · 메뉴 없음). 머리는 공개 머리(로그인 화면에서는 [로그인] 없음),
 * 옆에는 서비스 한 줄 소개와 패스키 안내(휴대폰 폭에서는 숨김), 가운데에 그 화면의 칸,
 * 바닥은 공개 화면과 같은 공개 바닥이다.
 */
export default function AuthLayout() {
  const session = useSession();
  const location = useLocation();
  const matches = useMatches();
  const onLogin = matches.some((match) => match.id === 'PG-AUTH-01');
  // 가입 · 첫 접속은 메일의 인증번호 · 링크가 필요하다 — 개발 서버에서만 보낸 메일 보기로 잇는다
  const mailStep = matches.some((match) => match.id === 'PG-AUTH-02' || match.id === 'PG-AUTH-03');
  const decision = decideRoute(routeAccess(matches, 'pre-auth'), session.status);
  // 로그인한 채 활성화 링크를 열면 대시보드로 보내지 않는다 — 보내면 주소의 코드가 사라진다
  const activating = matches.some((match) => match.id === 'PG-AUTH-03');

  // 소유자 계정으로 로그인한 사람에게는 가입의 마지막 단계(내 업무 계정 만들기)를 연다
  const lastSignupStep = decision === 'to-home' && staysOnPreAuth(matches, session.me?.kind);

  if (decision === 'to-home' && !activating && !lastSignupStep) {
    return <Navigate to={nextPath(location.search)} replace />;
  }
  return (
    <div className="flex min-h-dvh flex-col bg-surface-bg">
      <PublicHead variant={onLogin ? 'auth-login' : 'auth'} />
      <div className="mx-auto flex w-full max-w-(--mlaa-size-auth-max) flex-1 flex-col gap-6 px-4 py-8 tablet:flex-row">
        <aside className="hidden w-(--mlaa-size-auth-guide) shrink-0 flex-col gap-3 tablet:flex">
          <p data-design-id="auth:sd-line" className="text-lg font-semibold text-text-strong">
            {SERVICE_LINE}
          </p>
          <p data-design-id="auth:sd-pk" className="text-md leading-body text-text-muted">
            {t('auth.side.passkey')}
          </p>
        </aside>
        <main
          id="main"
          className="flex min-w-0 flex-1 flex-col rounded-panel border border-surface-border bg-surface-raised p-6"
        >
          {decision === 'wait' ? (
            <p role="status">{t('common.loading')}</p>
          ) : decision === 'to-home' && !lastSignupStep ? (
            <SignedInActivation onLoggedOut={session.retry} />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
      {mailStep ? <DevMailLink /> : null}
      <PublicFoot />
    </div>
  );
}

/**
 * 로그인한 채 첫 접속(활성화) 링크를 연 사람 — 지금 계정에서 로그아웃하면 같은 주소(코드 포함)로 이어서 첫 접속을 한다.
 * 주소를 바꾸지 않으므로 링크의 코드가 남는다.
 */
function SignedInActivation({ onLoggedOut }: { onLoggedOut: () => void }) {
  const navigate = useNavigate();
  const { logout, busy, failed } = useLogout();
  return (
    <section aria-labelledby="activate-signed-in" className="flex flex-col gap-3">
      <h1 id="activate-signed-in" className="text-2xl font-bold text-text-strong">
        {t('activate.signedIn.title')}
      </h1>
      <p className="text-lg leading-body text-text-default">{t('activate.signedIn.body')}</p>
      {failed ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('account.logout.failed')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          busy={busy}
          busyLabel={t('account.logout.busy')}
          onClick={() =>
            void logout().then((done) => {
              // 세션을 다시 읽어 「로그인하지 않음」이 되면 같은 주소의 첫 접속 화면이 열린다
              if (done) onLoggedOut();
            })
          }
        >
          {t('activate.signedIn.logout')}
        </Button>
        <Button onClick={() => navigate('/')}>{t('activate.signedIn.stay')}</Button>
      </div>
    </section>
  );
}
