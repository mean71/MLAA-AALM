import { useParams } from 'react-router';
import { RequirementDetailPage } from '../../features/requirements';

/** 요구사항 상세 */
export default function RequirementDetailRoute() {
  const { projectId = '', requirementId = '' } = useParams();
  return (
    <RequirementDetailPage
      key={requirementId}
      projectId={projectId}
      requirementId={requirementId}
    />
  );
}
