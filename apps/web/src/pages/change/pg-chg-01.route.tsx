import { useParams } from 'react-router';
import { ChangeRequestsPage } from '../../features/change';

/** 변경 요청 목록 */
export default function ChangeRequestsRoute() {
  const { projectId = '' } = useParams();
  return <ChangeRequestsPage key={projectId} projectId={projectId} />;
}
