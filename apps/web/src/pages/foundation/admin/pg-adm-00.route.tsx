import { useNavigate } from 'react-router';
import { OpsEntryPage } from '../../../features/foundation/admin';
import { isServiceAdmin, useSession } from '../../../features/foundation/auth';
import { NotFoundState } from '../../../shared/ui/state/state-panel';

/**
 * 서비스 관리 입구 — 서비스 관리자 계정에만 열린다.
 * 다른 계정 종류에는 없는 주소와 같은 글을 보인다(입구가 있다는 것도 알리지 않는다).
 */
export default function OpsEntryRoute() {
  const session = useSession();
  const navigate = useNavigate();
  if (!isServiceAdmin(session.me)) {
    return <NotFoundState onHome={() => navigate('/')} />;
  }
  return <OpsEntryPage />;
}
