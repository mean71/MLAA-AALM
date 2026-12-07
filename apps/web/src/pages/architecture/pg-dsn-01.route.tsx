import { useParams, useSearchParams } from 'react-router';
import {
  ArchitectureDefinitionPage,
  ArchitectureFigure,
  ArchitectureHub,
  DOCUMENT_FORM,
} from '../../features/architecture';
import { DocumentFormPage } from '../../features/documents';

/**
 * 아키텍처 정의서 — 아키텍처 설계 메뉴의 첫 탭. 「문서」 탭(?tab=document)은 같은 주소에서 문서 보기(종이 모양)를 연다 —
 * 3 맥락과 범위 · 7 배포 뷰 절은 종이에도 같은 그림과 선의 뜻을 싣는다. 내보내기 · 확정본은 문서 보기에만 둔다.
 */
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
        <DocumentFormPage
          projectId={projectId}
          form={DOCUMENT_FORM}
          back={{
            to: '/projects/' + encodeURIComponent(projectId) + '/architecture',
            label: '아키텍처 정의서로',
          }}
          figure={(section) =>
            section.id === 's3' || section.id === 's7' ? (
              <div className="mb-3">
                <ArchitectureFigure
                  projectId={projectId}
                  view={section.id === 's3' ? 'context' : 'deployment'}
                  withRelations
                />
              </div>
            ) : null
          }
        />
      ) : (
        <ArchitectureDefinitionPage projectId={projectId} />
      )}
    </ArchitectureHub>
  );
}
