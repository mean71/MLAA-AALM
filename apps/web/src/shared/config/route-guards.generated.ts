// 생성 대상 — 손으로 둔 임시. 정보 구조의 접근 칸을 풀어 쓴 표이고, 생성기가 저장소에 오면 생성물로 바뀐다.
// 지금은 구현된 라우트만 적는다. 라우트 ID = 화면 번호.

/**
 * 라우트에 들어올 수 있는 조건
 * - pre-auth: 로그인 전 화면(로그인한 사람은 대시보드로)
 * - signed-in: 로그인만 하면 됨
 * - 행위 ID 목록: 그 가운데 하나라도 할 수 있어야 함(판정은 서버 — 화면 쪽은 편의)
 */
export type RouteAccess = 'pre-auth' | 'signed-in' | readonly string[];

export const ROUTE_ACCESS = {
  'PG-AUTH-01': 'pre-auth',
  'PG-AUTH-02': 'pre-auth',
  'PG-AUTH-03': 'pre-auth',
  'PG-HOME-01': 'signed-in',
  'PG-ORG-01': [
    'P-ACCOUNT-ISSUE',
    'P-ACCOUNT-LINK',
    'P-MEMBER-WRITE',
    'P-TEAM-WRITE',
    'P-GRANT',
    'P-ROLE-WRITE',
    'P-POLICY-CHANGE',
    'P-GROUP-WRITE',
  ],
  'PG-PRJ-01': ['P-VIEW-CONTENT'],
  'PG-REQ-01': ['P-VIEW-CONTENT'],
  'PG-REQ-03': ['P-VIEW-CONTENT'],
  'PG-REQ-12': ['P-VIEW-CONTENT'],
  'PG-CHG-01': ['P-VIEW-CONTENT'],
  'PG-CHG-02': ['P-VIEW-CONTENT'],
} as const satisfies Record<string, RouteAccess>;

export type RouteId = keyof typeof ROUTE_ACCESS;
