import { useParams } from 'react-router';

import { DataDesignPage, DocumentPicker } from '../../features/data-design';
import { DocumentFormPage, ProjectExportItem, SignBox } from '../../features/documents';
import { useSession } from '../../features/foundation/auth';

/** 데이터 설계 — 현황 · 문서 · 관계 모델 · 테이블 정의서 · 무결성. 문서 탭의 조직 이름과 내보내기 도구는 이 자리에서 엮는다 */
export default function DataDesignRoute() {
  const { projectId = '' } = useParams();
  const session = useSession();
  return (
    <DataDesignPage
      key={projectId}
      projectId={projectId}
      orgName={session.me?.org_name ?? ''}
      signBox={<SignBox screenId="PG-REQ-12" />}
      tableSpec={
        <DocumentFormPage
          projectId={projectId}
          form="테이블 정의서"
          back={{
            to: '/projects/' + encodeURIComponent(projectId) + '/design/data?tab=tables',
            label: '테이블 정의서로',
          }}
          composition={<DocumentPicker />}
        />
      }
      exportTools={(projectName) => (
        <ProjectExportItem
          projectId={projectId}
          projectName={projectName}
          designId="PG-REQ-12:b-exp"
        />
      )}
    />
  );
}
