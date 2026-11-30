import { Navigate, Outlet, useLocation, useMatches } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { decideRoute, nextPath, routeAccess } from '../router/guard';
import { PublicHead } from './public-head';

/**
 * 배치 틀 — 로그인 전(상단 바 · 메뉴 없음). 머리는 공개 머리(로그인 화면에서는 [로그인] 없음),
 * 옆에는 패스키 안내, 가운데에 그 화면의 칸이 온다.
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
      <PublicHead variant={onLogin ? 'auth-login' : 'auth'} />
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
