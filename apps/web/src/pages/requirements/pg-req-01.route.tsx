import { useParams } from 'react-router';
import { RequirementsPage } from '../../features/requirements';

/** 요구사항 */
export default function RequirementsRoute() {
  const { projectId = '' } = useParams();
  // 쓰기 권한은 내 유효 권한 조회가 계약에서 오면 잇는다 — 그때까지는 서버가 판정한다
  return <RequirementsPage projectId={projectId} canWrite={null} />;
}
