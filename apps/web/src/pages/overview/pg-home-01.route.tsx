import { Navigate } from 'react-router';
import { OPS_ENTRY_PATH } from '../../features/foundation/admin';
import { isServiceAdmin, useSession } from '../../features/foundation/auth';
import { DashboardPage } from '../../features/overview';
import { canDo, useOrgPermissions } from '../../shared/api/use-org-permissions';

function Dashboard() {
  const permissions = useOrgPermissions();
  // 프로젝트 만들기는 조직 범위의 만들기 권한이 있는 계정 — 소유자 계정 · 그 권한이 든 역할을 받은 업무 계정
  return <DashboardPage canCreate={canDo(permissions, 'P-PROJECT-CREATE') === true} />;
}

/**
 * 로그인 뒤 첫 화면 — 프로젝트 목록.
 * 서비스 관리자 계정은 프로젝트 권한을 갖지 못하므로 목록을 그리지 않고 서비스 관리 입구로 보낸다.
 */
export default function DashboardRoute() {
  const session = useSession();
  if (isServiceAdmin(session.me)) {
    return <Navigate to={OPS_ENTRY_PATH} replace />;
  }
  return <Dashboard />;
}
