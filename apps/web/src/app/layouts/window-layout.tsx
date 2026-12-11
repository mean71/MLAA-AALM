import { Navigate, Outlet, useLocation, useMatches } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { ErrorState } from '../../shared/ui/state/state-panel';
import { decideRoute, loginPath, routeAccess } from '../router/guard';

/**
 * 배치 틀 — 바깥 프로그램이 여는 창. 메뉴 없이 그 화면의 칸 하나만 둔다.
 * 로그인하지 않았으면 로그인한 뒤 같은 주소(이 앱 안의 경로)로 돌아온다.
 */
export default function WindowLayout() {
  const session = useSession();
  const location = useLocation();
  const matches = useMatches();
  const decision = decideRoute(routeAccess(matches, 'signed-in'), session.status);
  if (decision === 'to-login') {
    return <Navigate to={loginPath(location)} replace />;
  }
  return (
    <div className="flex min-h-dvh flex-col items-center gap-3 bg-surface-bg px-4 py-8">
      {/* 어느 서비스의 창인지 — 링크는 아니다(여기서 다른 곳으로 나가지 않는다) */}
      <p className="flex w-full max-w-2xl items-center gap-2 font-mono text-xl font-bold text-text-strong">
        <span
          aria-hidden="true"
          className="grid size-7 place-items-center rounded-md bg-linear-to-br from-brand-primary to-brand-signal-2 text-md text-brand-on-primary"
        >
          M
        </span>
        {t('app.name')}
      </p>
      <main
        id="main"
        className="h-fit w-full max-w-2xl min-w-0 rounded-panel border border-surface-border bg-surface-raised p-6"
      >
        {decision === 'wait' ? (
          <p role="status">{t('common.loading')}</p>
        ) : decision === 'error' ? (
          <ErrorState error={undefined} onRetry={session.retry} retrying={false} />
        ) : (
          <Outlet />
        )}
      </main>
    </div>
  );
}
