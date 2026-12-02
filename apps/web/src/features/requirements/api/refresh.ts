import { useWriteInvalidation } from '../../../shared/api/invalidation';
export function useRequirementRefresh(projectId: string, recordId?: string) {
  return useWriteInvalidation(
    [
      'post_projects_project_id_records',
      'put_records_record_id',
      'post_approvals',
      'post_projects_project_id_change_requests',
    ],
    { project_id: projectId, record_id: recordId },
  );
}
