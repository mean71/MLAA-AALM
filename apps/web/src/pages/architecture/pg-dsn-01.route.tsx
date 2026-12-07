import { useParams, useSearchParams } from 'react-router';
import {
  ArchitectureDefinitionPage,
  ArchitectureDocumentPage,
  ArchitectureHub,
} from '../../features/architecture';

/** 아키텍처 정의서 — 아키텍처 설계 메뉴의 첫 탭. 「문서」 탭(?tab=document)은 같은 주소에서 문서 보기를 연다 */
export default function ArchitectureRoute() {
  const { projectId = '' } = useParams();
  const [params] = useSearchParams();
  const document = params.get('tab') === 'document';
  return (
    <ArchitectureHub
      key={projectId}
      projectId={projectId}
      tab={document ? 'document' : 'definition'}
    >
      {document ? (
        <ArchitectureDocumentPage projectId={projectId} />
      ) : (
        <ArchitectureDefinitionPage projectId={projectId} />
      )}
    </ArchitectureHub>
  );
}
