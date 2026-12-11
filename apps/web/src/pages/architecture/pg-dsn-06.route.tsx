import { useParams } from 'react-router';
import { ArchitectureHub } from '../../features/architecture';
import { SecurityDesignPage } from '../../features/design';

/** 보안 설계 · 위협 모델 — 아키텍처 설계 메뉴의 탭 */
export default function SecurityDesignRoute() {
  const { projectId = '' } = useParams();
  return (
    <ArchitectureHub key={projectId} projectId={projectId} tab="security">
      <SecurityDesignPage projectId={projectId} />
    </ArchitectureHub>
  );
}
