import { useParams } from 'react-router';

import { DataDesignPage, dataDesignTabPath, TABLE_SPEC_FORM } from '../../features/data-design';
import { DocumentFormPage } from '../../features/documents';

/** 데이터 설계 — 현황 · 문서 · 관계 모델 · 테이블 정의서 · 무결성. 문서 탭의 문서 보기는 이 자리에서 엮는다 */
export default function DataDesignRoute() {
  const { projectId = '' } = useParams();
  const base = '/projects/' + encodeURIComponent(projectId);
  return (
    <DataDesignPage
      key={projectId}
      projectId={projectId}
      documents={
        <DocumentFormPage
          projectId={projectId}
          form={TABLE_SPEC_FORM}
          back={{ to: dataDesignTabPath(base, 'tables'), label: '테이블 정의서로' }}
        />
      }
    />
  );
}
