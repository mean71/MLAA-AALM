import { Outlet } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import AppShell from './app-shell';

/**
 * 배치 틀 — 맞는 화면이 없는 주소(없음 · 권한 없음).
 * 로그인한 사람에게는 앱 틀(상단 바 · 왼쪽 메뉴) 안의 본문 자리에, 로그인 전에는 틀 없이 보인다.
 */
export default function LostLayout() {
  const session = useSession();
  if (session.status === 'signed-in') {
    return <AppShell />;
  }
  return (
    <main id="main" className="min-h-dvh bg-surface-bg">
      {session.status === 'loading' ? <p role="status">{t('common.loading')}</p> : <Outlet />}
    </main>
  );
}
