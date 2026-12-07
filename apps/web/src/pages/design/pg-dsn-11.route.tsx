import { useParams } from 'react-router';
import { ScreenListPage } from '../../features/design';

/** 화면 설계 — 화면 목록 */
export default function ScreenListRoute() {
  const { projectId = '' } = useParams();
  return <ScreenListPage key={projectId} projectId={projectId} />;
}
