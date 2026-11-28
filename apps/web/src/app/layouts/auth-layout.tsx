import { Link, Navigate, Outlet, useLocation, useMatches } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { decideRoute, nextPath, routeAccess } from '../router/guard';

/**
 * 배치 틀 — 로그인 전(상단 바 · 메뉴 없음, 자기 머리를 쓴다).
 * 머리에는 서비스 이름과 [로그인], 옆에는 패스키 안내, 가운데에 그 화면의 칸이 온다.
 */
export default function AuthLayout() {
  const session = useSession();
  const location = useLocation();
  const matches = useMatches();
  const onLogin = matches.some((match) => match.id === 'PG-AUTH-01');
  const decision = decideRoute(routeAccess(matches, 'pre-auth'), session.status);

  if (decision === 'to-home') {
    return <Navigate to={nextPath(location.search)} replace />;
  }
  return (
    <div className="flex min-h-dvh flex-col bg-surface-bg">
      <header className="flex h-12 items-center justify-between px-4">
        <span className="font-mono text-xl font-bold text-text-strong">{t('app.name')}</span>
        {onLogin ? null : (
          <Link
            to="/login"
            className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-lg font-semibold text-text-strong hover:bg-state-hover"
          >
            {t('auth.toLogin')}
          </Link>
        )}
      </header>
      <div className="mx-auto flex w-full max-w-(--mlaa-size-auth-max) flex-1 flex-col gap-6 px-4 py-8 tablet:flex-row">
        <aside className="hidden w-(--mlaa-size-auth-guide) shrink-0 text-md leading-body text-text-muted tablet:block">
          {t('auth.side.passkey')}
        </aside>
        <main
          id="main"
          className="flex min-w-0 flex-1 flex-col rounded-panel border border-surface-border bg-surface-raised p-6"
        >
          {decision === 'wait' ? <p role="status">{t('common.loading')}</p> : <Outlet />}
        </main>
      </div>
    </div>
  );
}
