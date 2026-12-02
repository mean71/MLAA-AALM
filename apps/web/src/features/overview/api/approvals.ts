import { useQuery } from '@tanstack/react-query';
import { qOptions } from '../../../shared/api/queries.generated';

/** 한 기록의 승인 기록 — 같은 조회 정의에 결재할 일 목록도 묶여 있어 연산을 골라 부른다 */
export function useApprovals(targetId: string, page: number, enabled: boolean) {
  return useQuery({
    ...qOptions('Q-0019-01', 'get_approvals', { query: { target_id: targetId, page, size: 25 } }),
    enabled,
  });
}
