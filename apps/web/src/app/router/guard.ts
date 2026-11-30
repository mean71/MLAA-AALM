import {
  ROUTE_ACCESS,
  type RouteAccess,
  type RouteId,
} from '../../shared/config/route-guards.generated';

/** 세션 확인의 지금 상태 */
export type SessionStatus = 'loading' | 'signed-in' | 'signed-out' | 'error';

/**
 * 라우트에 들어온 사람에게 무엇을 보일지
 * - wait: 세션을 확인하는 동안(뼈대)
 * - render: 화면을 그린다
 * - to-login: 로그인 화면으로(로그인 뒤 원래 주소로 돌아온다)
 * - to-home: 대시보드로(로그인 전 화면에 로그인한 사람이 왔을 때)
 * - error: 세션을 확인하지 못함(오류 상태와 [다시 시도])
 */
export type GuardDecision = 'wait' | 'render' | 'to-login' | 'to-home' | 'error';

/**
 * 가드 판정 — 편의일 뿐이다. 볼 권한과 행위 권한은 서버가 호출마다 판정하고,
 * 화면은 서버의 「없음」 · 「권한 없음」 응답을 받아 그 주소 그대로 없음 화면을 보인다.
 */
export function decideRoute(access: RouteAccess, session: SessionStatus): GuardDecision {
  if (access === 'public') return 'render';
  if (session === 'loading') {
    return 'wait';
  }
  if (access === 'pre-auth') {
    // 세션을 확인하지 못해도 로그인 전 화면은 연다
    return session === 'signed-in' ? 'to-home' : 'render';
  }
  if (session === 'error') {
    return 'error';
  }
  return session === 'signed-in' ? 'render' : 'to-login';
}

const NEXT_PARAM = 'next';

/** 로그인 뒤 돌아갈 주소를 실은 로그인 주소 */
export function loginPath(from: { pathname: string; search: string }): string {
  const target = `${from.pathname}${from.search}`;
  if (target === '/' || target === '') {
    return '/login';
  }
  return `/login?${NEXT_PARAM}=${encodeURIComponent(target)}`;
}

/**
 * 로그인하지 않은 사람이 로그인이 필요한 화면에 왔을 때 갈 곳.
 * 첫 주소(`/`)로 오면 서비스 소개, 다른 주소는 로그인(돌아올 주소를 싣는다)
 */
export function signedOutPath(from: { pathname: string; search: string }): string {
  if (from.pathname === '/' && from.search === '') {
    return '/about';
  }
  return loginPath(from);
}

/**
 * 로그인 뒤 돌아갈 주소 — 이 앱 안의 경로만 받는다.
 * 다른 사이트 주소(//host, http:…)나 로그인 전 화면이면 대시보드로 보낸다.
 */
export function nextPath(search: string): string {
  const next = new URLSearchParams(search).get(NEXT_PARAM);
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return '/';
  }
  if (/^\/(login|signup|activate)(\/|\?|$)/.test(next)) {
    return '/';
  }
  return next;
}

/** 중첩 라우트에서 마지막 화면의 생성 접근 조건을 읽는다. */
export function routeAccess(
  matches: readonly { id: string }[],
  fallback: RouteAccess,
): RouteAccess {
  for (const match of [...matches].reverse()) {
    if (Object.hasOwn(ROUTE_ACCESS, match.id)) return ROUTE_ACCESS[match.id as RouteId];
  }
  return fallback;
}
