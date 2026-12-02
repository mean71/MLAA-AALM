import { ROUTE_ACCESS } from '../../../../shared/config/route-guards.generated';

/** 서비스 관리 입구의 주소 — 서비스 관리자 계정이 로그인하면 여기로 온다 */
export const OPS_ENTRY_PATH = '/ops';

/** 운영 제어 · 가입 초대의 주소 */
export const OPS_CONTROLS_PATH = '/ops/invitations';

/** 열린 서비스 관리 화면 — 메뉴 차례 */
const OPS_SCREENS = [{ id: 'PG-ADM-01', path: OPS_CONTROLS_PATH }] as const;

/**
 * 입구에서 넘겨 줄 첫 화면 — 서비스 범위의 내 유효 권한으로 들어갈 수 있는 첫 서비스 관리 화면. 없으면 null.
 * 들어갈 수 있는지는 화면의 접근 조건(행위 가운데 하나)으로 본다 — 막는 것은 언제나 서버다.
 */
export function firstOpsScreen(actions: readonly string[]): string | null {
  for (const screen of OPS_SCREENS) {
    const access = ROUTE_ACCESS[screen.id];
    if (typeof access === 'string' || access.some((action) => actions.includes(action))) {
      return screen.path;
    }
  }
  return null;
}
