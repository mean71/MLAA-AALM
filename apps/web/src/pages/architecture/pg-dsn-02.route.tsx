import { Navigate, useParams } from 'react-router';
import { ArchitectureHub, ArchitectureViewsPage, isView } from '../../features/architecture';

/** 아키텍처 뷰 — 맥락 · 컨테이너 · 배포. 모르는 뷰 이름은 맥락으로 */
export default function ArchitectureViewsRoute() {
  const { projectId = '', viewId } = useParams();
  if (!isView(viewId)) {
    return (
      <Navigate
        replace
        to={'/projects/' + encodeURIComponent(projectId) + '/architecture/views/context'}
      />
    );
  }
  return (
    <ArchitectureHub key={projectId} projectId={projectId} tab="views">
      <ArchitectureViewsPage key={viewId} projectId={projectId} view={viewId} />
    </ArchitectureHub>
  );
}
