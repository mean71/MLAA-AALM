import { useParams } from 'react-router';
import { WorkListPage } from '../../features/schedule';

/** WBS · 일정 */
export default function WorkListRoute() {
  const { projectId = '' } = useParams();
  return <WorkListPage key={projectId} projectId={projectId} />;
}
