import { useNavigate } from 'react-router';
import { SignupGatePage } from '../../../features/foundation/admin';
import { isServiceAdmin, useSession } from '../../../features/foundation/auth';
import { NotFoundState } from '../../../shared/ui/state/state-panel';

/**
 * 운영 제어 · 가입 초대 — 서비스 관리자 계정에만 열린다.
 * 다른 계정 종류에는 없는 주소와 같은 글을 보인다(서버도 서비스 관리 연산에 없음으로 답한다).
 */
export default function SignupGateRoute() {
  const session = useSession();
  const navigate = useNavigate();
  if (!isServiceAdmin(session.me)) {
    return <NotFoundState onHome={() => navigate('/')} />;
  }
  return <SignupGatePage />;
}
