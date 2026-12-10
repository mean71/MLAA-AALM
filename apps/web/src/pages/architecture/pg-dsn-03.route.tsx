import { useParams } from 'react-router';
import { ArchitectureHub, ArchitectureStructurePage } from '../../features/architecture';

/** 컴포넌트 · 패키지 구조 — 아키텍처 설계 메뉴 안의 탭(코드 구조) */
export default function ArchitectureStructureRoute() {
  const { projectId = '' } = useParams();
  return (
    <ArchitectureHub key={projectId} projectId={projectId} tab="structure">
      <ArchitectureStructurePage projectId={projectId} />
    </ArchitectureHub>
  );
}
