import { useParams } from 'react-router';
import { WorkDetailPage } from '../../features/schedule';

/** 작업 상세 */
export default function WorkDetailRoute() {
  const { projectId = '', workItemId = '' } = useParams();
  return <WorkDetailPage key={workItemId} projectId={projectId} workId={workItemId} />;
}
