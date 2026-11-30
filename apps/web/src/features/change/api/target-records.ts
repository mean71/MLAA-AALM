import { useQueries } from '@tanstack/react-query';
import { qOptions } from '../../../shared/api/queries.generated';

/** 변경 요청이 묶은 대상 기록들을 한꺼번에 읽는다 — 줄마다 지금 버전 · 승인본 유무를 본다 */
export function useTargetRecords(targetIds: readonly string[]) {
  return useQueries({
    queries: targetIds.map((id) => ({
      ...qOptions('Q-0023-02', { path: { record_id: id } }),
      retry: false,
    })),
  });
}
