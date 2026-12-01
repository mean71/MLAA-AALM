import { useSession } from '../../features/foundation/auth';
import { DashboardPage } from '../../features/overview';
import { canDo, useOrgPermissions } from '../../shared/api/use-org-permissions';

/** 로그인 뒤 첫 화면 — 프로젝트 목록 */
export default function DashboardRoute() {
  const { me } = useSession();
  const permissions = useOrgPermissions();
  // 프로젝트 만들기는 조직 범위의 만들기 권한이 있는 계정 — 소유자 계정 · 조직 관리자 · 프로젝트 등록을 켠 업무 계정
  return (
    <DashboardPage
      canCreate={canDo(permissions, 'P-PROJECT') === true}
      afterCreate={me?.kind === '소유자' ? 'grant' : 'open'}
    />
  );
}
