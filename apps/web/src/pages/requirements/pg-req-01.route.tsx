import { useParams } from 'react-router';
import { RequirementsPage } from '../../features/requirements';
import { canWriteKind, useProjectPermissions } from '../../shared/api/use-project-permissions';

/** 요구사항 — 쓰기 단추는 이 프로젝트에서 요구를 쓸 수 있는 사람에게만 켠다 */
export default function RequirementsRoute() {
  const { projectId = '' } = useParams();
  const permissions = useProjectPermissions(projectId);
  return (
    <RequirementsPage
      projectId={projectId}
      canWrite={permissions.data ? canWriteKind(permissions.data, '요구') : null}
    />
  );
}
