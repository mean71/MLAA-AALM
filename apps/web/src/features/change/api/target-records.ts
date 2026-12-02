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

/**
 * 대상 기록마다 요청이 본 버전을 읽는다 — 비교에서 줄 ID 대신 그 줄의 이름(「수용 기준 1-2」)을 보이려고.
 * 반영된 뒤에는 지금 버전에서 그 줄이 빠졌을 수 있어 본 버전에서 찾는다.
 */
export function useSeenRecords(targets: ReadonlyArray<{ target_id: string; seen_ver: number }>) {
  return useQueries({
    queries: targets.map((target) => ({
      ...recordQueryOptions({
        path: { record_id: target.target_id },
        query: { version: target.seen_ver },
      }),
      retry: false,
    })),
  });
}
