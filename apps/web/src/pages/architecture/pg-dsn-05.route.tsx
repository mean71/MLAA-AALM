import { useParams } from 'react-router';
import { ArchitectureHub, ArchitectureStackPage } from '../../features/architecture';

/** 기술 스택 — 아키텍처 설계 메뉴 안의 탭(앱별 보기) */
export default function ArchitectureStackRoute() {
  const { projectId = '' } = useParams();
  return (
    <ArchitectureHub key={projectId} projectId={projectId} tab="stack">
      <ArchitectureStackPage projectId={projectId} />
    </ArchitectureHub>
  );
}
