import { useParams } from 'react-router';

import { DataDesignPage } from '../../features/data-design';
import { ProjectExportItem } from '../../features/documents';

/** 데이터 설계 — 현황 · 문서 · 관계 모델 · 테이블 정의서 · 무결성. 문서 탭의 내보내기 도구는 이 자리에서 엮는다 */
export default function DataDesignRoute() {
  const { projectId = '' } = useParams();
  return (
    <DataDesignPage
      key={projectId}
      projectId={projectId}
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
