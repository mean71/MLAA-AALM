import { useParams } from 'react-router';
import { DecisionsPage } from '../../features/decisions';

/** 결정 기록(ADR) */
export default function DecisionsRoute() {
  const { projectId = '' } = useParams();
  return <DecisionsPage key={projectId} projectId={projectId} />;
}
