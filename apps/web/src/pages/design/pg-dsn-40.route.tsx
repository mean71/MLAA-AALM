import { useParams } from 'react-router';
import { DetailedDesignPage } from '../../features/design';

/** 상세 설계 — 현황 · 문서 · 프로그램 설계 · 시퀀스 · 상태 전이(탭은 주소의 tab) */
export default function DetailedDesignRoute() {
  const { projectId = '' } = useParams();
  return <DetailedDesignPage key={projectId} projectId={projectId} />;
}
