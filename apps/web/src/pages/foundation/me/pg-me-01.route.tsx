import { useSearchParams } from 'react-router';
import { ProfilePage, SecurityPage } from '../../../features/foundation/auth';

/** 내 계정 — 프로필(처음 면) · 보안 설정(?tab=security) */
export default function MyAccountRoute() {
  const [search] = useSearchParams();
  return search.get('tab') === 'security' ? <SecurityPage /> : <ProfilePage />;
}
