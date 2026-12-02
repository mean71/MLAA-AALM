import { LoginPage } from '../../../features/foundation/auth';
import { UpcomingLegalNotice } from '../../../features/foundation/public';

/** 로그인 — 바뀔 약관 · 처리방침이 있으면 위에 안내한다 */
export default function LoginRoute() {
  return (
    <>
      <UpcomingLegalNotice />
      <LoginPage />
    </>
  );
}
