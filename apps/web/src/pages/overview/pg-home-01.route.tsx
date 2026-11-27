import { useSession } from '../../features/foundation/auth';
import { DashboardPage } from '../../features/overview';

/** 로그인 뒤 첫 화면 — 프로젝트 목록 */
export default function DashboardRoute() {
  const { me } = useSession();
  // 프로젝트는 업무 계정으로 만든다 — 소유자 계정에는 만들기 단추가 보이지 않는다
  return <DashboardPage canCreate={me?.kind === '작업'} />;
}
