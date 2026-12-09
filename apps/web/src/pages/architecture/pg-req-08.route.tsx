import { useParams } from 'react-router';
import { ArchitectureDriversPage, ArchitectureHub } from '../../features/architecture';

/** 드라이버 · 결정 · 위험 — 아키텍처 설계 메뉴 안의 탭 */
export default function ArchitectureDriversRoute() {
  const { projectId = '' } = useParams();
  return (
    <ArchitectureHub key={projectId} projectId={projectId} tab="drivers">
      <ArchitectureDriversPage projectId={projectId} />
    </ArchitectureHub>
  );
}
