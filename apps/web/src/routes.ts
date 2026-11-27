// 생성 대상 — 손으로 둔 임시. 라우트 표는 정보 구조에서 만드는 것이고, 생성기가 저장소에 오면 생성물로 바뀐다.
// 지금은 구현된 화면만 적는다. 화면 하나가 라우트 모듈 하나이고, 라우트 ID는 화면 번호다.
import { type RouteConfig, index, layout, route } from '@react-router/dev/routes';

export default [
  // 로그인 전 — 상단 바 · 메뉴 없음
  layout('app/layouts/auth-layout.tsx', [
    route('login', 'pages/foundation/auth/pg-auth-01.route.tsx', { id: 'PG-AUTH-01' }),
    route('signup', 'pages/foundation/auth/pg-auth-02.route.tsx', { id: 'PG-AUTH-02' }),
    route('activate', 'pages/foundation/auth/pg-auth-03.route.tsx', { id: 'PG-AUTH-03' }),
  ]),
  // 로그인 뒤 — 상단 바
  layout('app/layouts/app-shell.tsx', [
    index('pages/overview/pg-home-01.route.tsx', { id: 'PG-HOME-01' }),
    route('org/audit', 'pages/foundation/org/pg-org-07.route.tsx', { id: 'PG-ORG-07' }),
    route('org/users', 'pages/foundation/org/pg-org-01.route.tsx', { id: 'PG-ORG-01' }),
    route('org/users/:accountId', 'pages/foundation/org/pg-org-02.route.tsx', {
      id: 'PG-ORG-02',
    }),
  ]),
  // 프로젝트 — 상단 바 + 왼쪽 메뉴
  layout('app/layouts/project-shell.tsx', [
    route('projects/:projectId', 'app/layouts/project-scope.tsx', { id: 'PG-COM-10--scope' }, [
      index('pages/overview/pg-prj-01.route.tsx', { id: 'PG-PRJ-01' }),
      route('history', 'pages/history/pg-prj-02.route.tsx', { id: 'PG-PRJ-02' }),
      route('requirements', 'pages/requirements/pg-req-01.route.tsx', { id: 'PG-REQ-01' }),
      route('requirements/:requirementId', 'pages/requirements/pg-req-03.route.tsx', {
        id: 'PG-REQ-03',
      }),
      route('documents/requirements', 'pages/documents/pg-req-12.route.tsx', { id: 'PG-REQ-12' }),
      route('changes', 'pages/change/pg-chg-01.route.tsx', { id: 'PG-CHG-01' }),
      route('changes/:changeRequestId', 'pages/change/pg-chg-02.route.tsx', {
        id: 'PG-CHG-02',
      }),
    ]),
  ]),
  // 없음 · 권한 없음 — 맞는 화면이 없는 모든 주소
  route('*', 'pages/shared/pg-com-20.route.tsx', { id: 'PG-COM-20' }),
] satisfies RouteConfig;
