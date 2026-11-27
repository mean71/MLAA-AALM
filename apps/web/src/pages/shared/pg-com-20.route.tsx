import { useNavigate } from 'react-router';
import { NotFoundState } from '../../shared/ui/state/state-panel';

/** 없음 · 권한 없음 — 맞는 화면이 없는 모든 주소 */
export default function NotFoundRoute() {
  const navigate = useNavigate();
  return (
    <main id="main" className="min-h-dvh bg-surface-bg">
      <NotFoundState onHome={() => navigate('/')} />
    </main>
  );
}
