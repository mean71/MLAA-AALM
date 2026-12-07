import { useParams } from 'react-router';
import { DecisionNewPage } from '../../features/decisions';

/** 의사결정 편집 양식 — 새 결정 */
export default function DecisionNewRoute() {
  const { projectId = '' } = useParams();
  return <DecisionNewPage key={projectId} projectId={projectId} />;
}
