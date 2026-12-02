import { Navigate } from 'react-router';

/** 프로젝트를 열면 요구사항으로 보낸다 — 프로젝트 대시보드의 현황은 아직 읽을 것이 없다 */
export default function ProjectDashboardRoute() {
  return <Navigate to="requirements" replace />;
}
