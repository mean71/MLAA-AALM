import { SignupPage, WorkAccountStep, useSession } from '../../../features/foundation/auth';

/**
 * 가입 — 패스키 등록 · 복구 코드 보관까지 이 화면 안의 단계로 잇는다.
 * 소유자 계정으로 로그인한 사람에게는 마지막 단계(내 업무 계정 만들기)를 연다.
 */
export default function SignupRoute() {
  const session = useSession();
  if (session.status === 'signed-in' && session.me?.kind === '소유자') {
    return <WorkAccountStep me={session.me} onLoggedOut={session.retry} />;
  }
  return <SignupPage />;
}
