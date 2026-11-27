import { Navigate, Outlet, useLocation } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { Skeleton } from '../../shared/ui/base/skeleton';
import { ErrorState } from '../../shared/ui/state/state-panel';
import { decideRoute, loginPath } from '../router/guard';
import { useMenuState } from './menu-state';
import type { NavTree } from './nav';
import { SideMenu } from './side-menu';
import { TopBar } from './top-bar';

/**
 * 로그인 뒤의 틀 — 상단 바 + 왼쪽 메뉴 + 본문.
 * 화면이 바뀌어도 틀은 다시 그리지 않고 본문만 바뀐다.
 */
export function ShellFrame({ nav }: { nav: NavTree }) {
  const session = useSession();
  const location = useLocation();
  const menu = useMenuState();
  const decision = decideRoute('signed-in', session.status);

  if (decision === 'to-login') {
    return <Navigate to={loginPath(location)} replace />;
  }
  const menuOpen = menu.mode === 'open' || menu.mode === 'drawer';
  return (
    <div className="flex h-dvh flex-col bg-frame-bg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-toast focus:bg-surface-raised focus:p-2"
      >
        {t('shell.skip')}
      </a>
      <TopBar
        menuOpen={menuOpen}
        onToggleMenu={menu.toggle}
        accountName={session.me?.member_name ?? null}
      />
      <div className="flex min-h-0 flex-1">
        {decision === 'render' ? (
          <SideMenu tree={nav} mode={menu.mode} onCloseDrawer={menu.closeDrawer} />
        ) : null}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-auto bg-surface-bg p-4">
          {decision === 'wait' ? (
            <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : decision === 'error' ? (
            <ErrorState error={session.error} onRetry={session.retry} retrying={session.retrying} />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
