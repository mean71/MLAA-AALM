import { useQuery } from '@tanstack/react-query';
import { isServiceAdmin, useSession } from '../../features/foundation/auth';
import { getApiV1MePermissionsOptions } from '../../shared/api/generated/@tanstack/react-query.gen';
import { shellNav } from './nav';
import { ShellFrame } from './shell-frame';

/**
 * 배치 틀 — 로그인 뒤, 프로젝트를 열지 않은 화면(상단 바 + 대시보드 아래의 메뉴).
 * 조직 메뉴는 조직 범위의 내 권한으로 들어갈 수 있는 화면만 보인다.
 * 서비스 관리자 계정에는 조직 메뉴 대신 서비스 관리 메뉴가 뜬다(조직 범위의 권한을 묻지 않는다).
 */
export default function AppShell() {
  const session = useSession();
  const serviceAdmin = isServiceAdmin(session.me);
  const permissions = useQuery({
    ...getApiV1MePermissionsOptions(),
    retry: false,
    enabled: session.status === 'signed-in' && !serviceAdmin,
  });
  return <ShellFrame nav={shellNav(serviceAdmin, permissions.data?.actions ?? null)} />;
}
