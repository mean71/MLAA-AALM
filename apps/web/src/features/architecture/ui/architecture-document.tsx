import { DocumentFormPage } from '../../documents';
import { DOCUMENT_FORM } from '../model/architecture';
import { ArchitectureFigure } from './architecture-figure';

/**
 * 아키텍처 정의서의 문서 보기 — 종이 모양(늘 밝음)으로 절 열둘을 싣는다. 3 맥락과 범위 · 7 배포 뷰 절은 종이에도 같은 그림과 선의 뜻을 함께 싣는다.
 * 내보내기 · 확정본 발행은 문서 보기에만 둔다(지금은 검토본 보기).
 */
export function ArchitectureDocumentPage({ projectId }: { projectId: string }) {
  return (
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
  );
}
