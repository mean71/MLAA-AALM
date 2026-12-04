import { useParams } from 'react-router';
import { DecisionsHub } from '../../features/decisions';
import { DecisionsDocumentPage } from '../../features/documents';

/** 의사결정 관리대장 — 의사결정 메뉴의 「문서」 탭(띠와 탭은 그대로 남는다) */
export default function DecisionsDocumentRoute() {
  const { projectId = '' } = useParams();
  return (
    <DecisionsHub key={projectId} projectId={projectId} tab="documents">
      <DecisionsDocumentPage projectId={projectId} />
    </DecisionsHub>
  );
}
