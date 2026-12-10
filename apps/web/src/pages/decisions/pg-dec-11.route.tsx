import { useParams } from 'react-router';
import { BatchAnswerPage } from '../../features/decisions';

export default function BatchAnswerRoute() {
  const { projectId = '' } = useParams();
  return <BatchAnswerPage key={projectId} projectId={projectId} />;
}
