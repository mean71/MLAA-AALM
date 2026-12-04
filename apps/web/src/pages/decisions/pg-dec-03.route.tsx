import { useParams } from 'react-router';
import { DecisionDetailPage } from '../../features/decisions';

/** 의사결정 상세 */
export default function DecisionDetailRoute() {
  const { projectId = '', decisionId = '' } = useParams();
  return <DecisionDetailPage key={decisionId} projectId={projectId} decisionId={decisionId} />;
}
