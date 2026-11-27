import { Navigate, Outlet, useLocation } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { decideRoute, nextPath } from '../router/guard';

/** 배치 틀 — 로그인 전(상단 바 · 메뉴 없음, 자기 머리를 쓴다) */
export default function AuthLayout() {
  const session = useSession();
  const location = useLocation();
  const decision = decideRoute('pre-auth', session.status);

  if (decision === 'to-home') {
    return <Navigate to={nextPath(location.search)} replace />;
  }
  return (
    <div className="flex min-h-dvh flex-col bg-surface-bg">
      <header className="flex h-12 items-center px-4 font-mono text-xl font-bold text-text-strong">
        {t('app.name')}
      </header>
      <main id="main" className="flex flex-1 flex-col items-center px-4 py-8">
        {decision === 'wait' ? <p role="status">{t('common.loading')}</p> : <Outlet />}
      </main>
    </div>
  );
}
