import { useParams } from 'react-router';
import { DecisionsDocumentPage } from '../../features/documents';

/** 의사결정 관리대장 */
export default function DecisionsDocumentRoute() {
  const { projectId = '' } = useParams();
  return <DecisionsDocumentPage key={projectId} projectId={projectId} />;
}
