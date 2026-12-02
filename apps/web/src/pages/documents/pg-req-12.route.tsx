import { useParams } from 'react-router';
import { RequirementsDocumentPage } from '../../features/documents';

export default function RequirementsDocumentRoute() {
  const { projectId = '' } = useParams();
  return <RequirementsDocumentPage key={projectId} projectId={projectId} />;
}
