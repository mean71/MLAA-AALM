import { useParams } from 'react-router';
import { isServiceAdmin, useSession } from '../../features/foundation/auth';
import { useProjectPermissions } from '../../shared/api/use-project-permissions';
import { OPS_NAV, PROJECT_NAV, visibleNav } from './nav';
import { ShellFrame } from './shell-frame';

/**
 * 배치 틀 — 프로젝트를 연 동안(상단 바 + 그 프로젝트의 왼쪽 메뉴).
 * 메뉴는 이 프로젝트에서의 내 권한으로 들어갈 수 있는 화면만 보인다.
 * 서비스 관리자 계정은 프로젝트 권한을 갖지 못한다 — 프로젝트 주소로 와도 프로젝트 메뉴를 그리지 않는다.
 */
export default function ProjectShell() {
  const { projectId = '' } = useParams();
  const session = useSession();
  const permissions = useProjectPermissions(projectId, session.status === 'signed-in');
  if (isServiceAdmin(session.me)) {
    return <ShellFrame nav={OPS_NAV} />;
  }
  return <ShellFrame nav={visibleNav(PROJECT_NAV, permissions.data?.actions ?? null)} />;
}
