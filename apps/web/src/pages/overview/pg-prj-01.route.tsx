import { useParams } from 'react-router';
import { ProjectDashboardPage } from '../../features/overview';

/** 프로젝트를 열면 처음 보이는 화면 — 요구 · 작업 · 열린 일의 현황 */
export default function ProjectDashboardRoute() {
  const { projectId = '' } = useParams();
  return <ProjectDashboardPage projectId={projectId} />;
}
