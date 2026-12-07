import { useParams } from 'react-router';
import { DataDesignPage } from '../../features/design/data';

/** 데이터 설계 — 현황 · 문서 · 관계 모델 · 테이블 정의서 · 무결성 */
export default function DataDesignRoute() {
  const { projectId = '' } = useParams();
  return <DataDesignPage key={projectId} projectId={projectId} />;
}
