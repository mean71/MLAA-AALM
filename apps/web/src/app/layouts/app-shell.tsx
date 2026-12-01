import { useQuery } from '@tanstack/react-query';
import { useSession } from '../../features/foundation/auth';
import { getApiV1MePermissionsOptions } from '../../shared/api/generated/@tanstack/react-query.gen';
import { APP_NAV, visibleNav } from './nav';
import { ShellFrame } from './shell-frame';

/**
 * 배치 틀 — 로그인 뒤, 프로젝트를 열지 않은 화면(상단 바 + 대시보드 아래의 메뉴).
 * 조직 메뉴는 조직 범위의 내 권한으로 들어갈 수 있는 화면만 보인다.
 */
export default function AppShell() {
  const session = useSession();
  const permissions = useQuery({
    ...getApiV1MePermissionsOptions(),
    retry: false,
    enabled: session.status === 'signed-in',
  });
  return <ShellFrame nav={visibleNav(APP_NAV, permissions.data?.actions ?? null)} />;
}
