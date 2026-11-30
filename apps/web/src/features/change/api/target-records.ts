import { useQueries } from '@tanstack/react-query';
import { recordQueryOptions } from '../../../shared/api/use-record';

/** 변경 요청이 묶은 대상 기록들을 한꺼번에 읽는다 — 줄마다 지금 버전 · 승인본 유무를 본다 */
export function useTargetRecords(targetIds: readonly string[]) {
  return useQueries({
    queries: targetIds.map((id) => ({
      ...recordQueryOptions({ path: { record_id: id } }),
      retry: false,
    })),
  });
}
