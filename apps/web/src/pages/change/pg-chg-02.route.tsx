import { useParams } from 'react-router';
import { ChangeRequestDetailPage } from '../../features/change';

/** 변경 요청 상세(비교 · 승인) */
export default function ChangeRequestDetailRoute() {
  const { projectId = '', changeRequestId = '' } = useParams();
  return (
    <ChangeRequestDetailPage
      key={changeRequestId}
      projectId={projectId}
      changeRequestId={changeRequestId}
    />
  );
}
