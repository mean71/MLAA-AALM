import { useWriteInvalidation } from '../../../shared/api/invalidation';
export function useProjectRefresh() {
  return useWriteInvalidation(['post_projects']);
}
