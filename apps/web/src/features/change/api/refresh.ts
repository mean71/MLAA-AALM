import { useWriteInvalidation } from '../../../shared/api/invalidation';
export function useChangeRefresh(projectId: string) {
  return useWriteInvalidation(
    [
      'post_change_requests_change_request_id_apply',
      'post_change_requests_change_request_id_reject',
    ],
    { project_id: projectId },
  );
}
