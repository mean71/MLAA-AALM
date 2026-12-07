import { useParams } from 'react-router';
import { DocumentFormPage } from '../../features/documents';

/** WBS 표 — 작업을 계층 순서의 문서로 읽는다 */
export default function WorkDocumentRoute() {
  const { projectId = '' } = useParams();
  return (
    <DocumentFormPage
      key={projectId}
      projectId={projectId}
      form="WBS 표"
      back={{ to: `/projects/${projectId}/work`, label: 'WBS · 일정으로' }}
    />
  );
}
