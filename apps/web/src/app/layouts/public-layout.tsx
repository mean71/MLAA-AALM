import { Outlet } from 'react-router';
import { t } from '../../shared/i18n/t';

/** 배치 틀 — 공개(로그인 없이 여는 화면, 머리에는 로고만) */
export default function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-surface-bg">
      <header className="flex h-12 items-center px-4 font-mono text-xl font-bold text-text-strong">
        {t('app.name')}
      </header>
      <main id="main" className="flex-1 px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
