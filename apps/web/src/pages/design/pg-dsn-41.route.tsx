import { useParams } from 'react-router';
import { AuthzMatrixPage } from '../../features/design';

/** 권한 매트릭스 — 그 프로젝트가 설계한 권한 설계 기록의 역할 × 행위 */
export default function AuthzMatrixRoute() {
  const { projectId = '' } = useParams();
  return <AuthzMatrixPage key={projectId} projectId={projectId} />;
}
