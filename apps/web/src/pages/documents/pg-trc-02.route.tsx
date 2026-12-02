import { useParams } from 'react-router';
import { TraceDocumentPage } from '../../features/documents';

export default function TraceDocumentRoute() {
  const { projectId = '' } = useParams();
  return <TraceDocumentPage key={projectId} projectId={projectId} />;
}
