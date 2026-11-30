import { Navigate, useLocation, useNavigate } from 'react-router';
import { NotFoundState } from '../../shared/ui/state/state-panel';

/** 옮긴 주소 — 예전 주소로 오면 새 주소로 넘긴다 */
const MOVED: Readonly<Record<string, string>> = {
  '/about/features': '/about',
};

/** 없음 · 권한 없음 — 맞는 화면이 없는 모든 주소 */
export default function NotFoundRoute() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const moved = MOVED[pathname.replace(/\/+$/, '')];
  if (moved) {
    return <Navigate to={moved} replace />;
  }
  return (
    <main id="main" className="min-h-dvh bg-surface-bg">
      <NotFoundState onHome={() => navigate('/')} />
    </main>
  );
}
