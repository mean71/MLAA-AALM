import { useParams } from 'react-router';
import { AuditPage } from '../../features/overview';
export default function ProjectAuditRoute() {
  const { projectId = '' } = useParams();
  return <AuditPage projectId={projectId} />;
}
