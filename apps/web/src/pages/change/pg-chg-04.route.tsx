import { useParams } from 'react-router';
import { RecheckTargetsPage } from '../../features/change';

/** 재확인 대상 — 찾고 닫는 곳 */
export default function RecheckTargetsRoute() {
  const { projectId = '' } = useParams();
  return <RecheckTargetsPage key={projectId} projectId={projectId} />;
}
