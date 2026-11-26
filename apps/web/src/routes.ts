import { type RouteConfig, index } from '@react-router/dev/routes';

// 라우트 표 — 화면 하나가 라우트 모듈 하나다. 지금은 빌드 확인용 빈 화면뿐이다
export default [index('pages/start.tsx')] satisfies RouteConfig;
