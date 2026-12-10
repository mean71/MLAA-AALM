import { useParams } from 'react-router';
import { RequestsPage } from '../../features/decisions';

export default function RequestsRoute() {
  const { projectId = '' } = useParams();
  return <RequestsPage key={projectId} projectId={projectId} />;
}
