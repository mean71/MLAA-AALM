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

/**
 * 로그인 전 화면인데 로그인한 사람에게도 여는 자리 — 가입 화면의 마지막 단계(내 업무 계정 만들기)는
 * 소유자 계정으로 로그인한 사람의 것이다. 다른 계정 종류는 대시보드로 보낸다.
 */
export function staysOnPreAuth(matches: readonly { id: string }[], accountKind?: string): boolean {
  return accountKind === '소유자' && matches.some((match) => match.id === 'PG-AUTH-02');
}

const NEXT_PARAM = 'next';

/** 가입 흐름이 로그인 뒤 돌아오는 단 하나의 로그인 전 주소 — 내 업무 계정 만들기 */
const SIGNUP_LAST_STEP = '/signup?step=work-account';

/** 로그인 뒤 돌아갈 주소를 실은 로그인 주소 */
export function loginPath(from: { pathname: string; search: string }): string {
  const target = `${from.pathname}${from.search}`;
  if (target === '/' || target === '') {
    return '/login';
  }
  return `/login?${NEXT_PARAM}=${encodeURIComponent(target)}`;
}

/**
 * 로그인하지 않은 사람이 첫 주소(`/`, 검색어 없음)로 왔는가 — 그러면 주소를 바꾸지 않고
 * 대시보드 자리에 메인 페이지를 그린다. 다른 보호 주소는 로그인으로 보낸다(loginPath)
 */
export function isLandingPath(from: { pathname: string; search: string }): boolean {
  return from.pathname === '/' && from.search === '';
}

/**
 * 로그인 뒤 돌아갈 주소 — 이 앱 안의 경로만 받는다.
 * 다른 사이트 주소(//host, http:…)나 로그인 전 화면이면 대시보드로 보낸다.
 * 가입의 마지막 단계(내 업무 계정 만들기)만은 받는다 — 가입 ③ 뒤의 로그인이 그리로 돌아온다.
 */
export function nextPath(search: string): string {
  const next = new URLSearchParams(search).get(NEXT_PARAM);
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return '/';
  }
  if (next === SIGNUP_LAST_STEP) {
    return next;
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
