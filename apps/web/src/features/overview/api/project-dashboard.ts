import { useQueries, useQueryClient } from '@tanstack/react-query';

import { qOptions, useQ } from '../../../shared/api/queries.generated';

/** 작업 상태 — 막대의 차례(문제가 되는 것이 앞, 끝난 것이 뒤) */
export const WORK_STATUSES = [
  '차단',
  '사람 답변 대기',
  '승인 필요',
  '재확인 필요',
  '진행 중',
  '다음 예정',
  '준비 안 됨',
  '완료',
] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

/** 요구의 상태 · 우선순위 · 릴리스 — 요구 목록이 거르는 값 그대로 */
export const REQUIREMENT_STATES = ['초안', '승인'] as const;
export const REQUIREMENT_MOSCOW = ['필수', '권장', '선택', '제외'] as const;
export const REQUIREMENT_RELEASES = ['R1', 'R2', '나중', '제외'] as const;

/** 센 값 하나 — 아직 읽는 중이면 undefined */
export type Counted<Key extends string> = Readonly<Record<Key, number | undefined>>;

interface Counts<Key extends string> {
  counts: Counted<Key>;
  /** 모두 읽었는가 */
  ready: boolean;
  /** 읽다가 실패한 것이 있는가 */
  failed: boolean;
  /** 가장 늦게 읽은 시각(ms) — 읽은 것이 없으면 0 */
  updatedAt: number;
  refetch: () => void;
}

function gather<Key extends string>(
  keys: readonly Key[],
  results: readonly {
    data?: { total?: number };
    isError: boolean;
    dataUpdatedAt: number;
    refetch: () => unknown;
  }[],
): Counts<Key> {
  const counts = {} as Record<Key, number | undefined>;
  keys.forEach((key, index) => {
    counts[key] = results[index]?.data?.total;
  });
  return {
    counts,
    ready: results.every((result) => result.data),
    failed: results.some((result) => result.isError),
    updatedAt: Math.max(0, ...results.map((result) => result.dataUpdatedAt)),
    refetch: () => results.forEach((result) => void result.refetch()),
  };
}

/**
 * 작업 상태마다의 수 — 작업 목록을 상태로 좁혀 전체 수만 읽는다(쪽 25줄 하나씩, 상태마다 한 번).
 * 볼 권한이 닿는 작업만 센다(서버 판정). 그림이 보일 때만 읽는다.
 */
export function useWorkStatusCounts(projectId: string, enabled: boolean) {
  const results = useQueries({
    queries: WORK_STATUSES.map((status) => ({
      ...qOptions('Q-0012-01', {
        path: { project_id: projectId },
        query: { filter: [`status:eq:${status}`], page: 1, size: 25 as const },
      }),
      enabled,
      retry: false,
    })),
  });
  return gather(WORK_STATUSES, results);
}

/** 요구 수 — 상태 · 우선순위 · 릴리스마다. 우선순위 · 릴리스는 수용 기준 줄의 값이라 한 요구가 여러 값에 들 수 있다 */
export function useRequirementCounts(projectId: string, enabled: boolean) {
  const path = { project_id: projectId };
  const page = { page: 1, size: 25 as const };
  const states = useQueries({
    queries: REQUIREMENT_STATES.map((state) => ({
      ...qOptions('Q-0023-08', { path, query: { state, ...page } }),
      enabled,
      retry: false,
    })),
  });
  const moscow = useQueries({
    queries: REQUIREMENT_MOSCOW.map((value) => ({
      ...qOptions('Q-0023-08', { path, query: { moscow: value, ...page } }),
      enabled,
      retry: false,
    })),
  });
  const releases = useQueries({
    queries: REQUIREMENT_RELEASES.map((value) => ({
      ...qOptions('Q-0023-08', { path, query: { release: value, ...page } }),
      enabled,
      retry: false,
    })),
  });
  const byState = gather(REQUIREMENT_STATES, states);
  const byMoscow = gather(REQUIREMENT_MOSCOW, moscow);
  const byRelease = gather(REQUIREMENT_RELEASES, releases);
  return {
    byState,
    byMoscow,
    byRelease,
    ready: byState.ready && byMoscow.ready && byRelease.ready,
    failed: byState.failed || byMoscow.failed || byRelease.failed,
    updatedAt: Math.max(byState.updatedAt, byMoscow.updatedAt, byRelease.updatedAt),
    refetch: () => {
      byState.refetch();
      byMoscow.refetch();
      byRelease.refetch();
    },
  };
}

/** 열린 일 — 열린 변경 요청 수 · 열린 재확인 대상 수(결정 요청은 읽는 화면이 아직 없어 세지 않는다) */
export function useOpenWorkCounts(projectId: string) {
  const path = { project_id: projectId };
  const changes = useQ(
    'Q-0023-07',
    { path, query: { status: '열림', page: 1, size: 25 } },
    { retry: false },
  );
  const rechecks = useQ('Q-0047-02', { path, query: { page: 1, size: 25 } }, { retry: false });
  return {
    changes: changes.data?.total,
    rechecks: rechecks.data?.total,
    failed: changes.isError || rechecks.isError,
    updatedAt: Math.max(changes.dataUpdatedAt, rechecks.dataUpdatedAt),
    refetch: () => {
      void changes.refetch();
      void rechecks.refetch();
    },
  };
}

/** WBS 요소별 진척 — 맨 위 작업마다 완료 · 남은 하위 작업 수(작업 목록이 계산해 준다) */
export function useWbsProgress(projectId: string, page: number, size: 25 | 50 | 100) {
  return useQ(
    'Q-0012-01',
    { path: { project_id: projectId }, query: { filter: ['parent:eq:none'], page, size } },
    { retry: false },
  );
}

/** 다음 작업 — 앞 작업이 모두 끝났고 사람의 답을 기다리지 않는 작업, 연결된 요구의 우선순위 순 */
export function useNextWorkSummary(projectId: string) {
  return useQ(
    'Q-0012-03',
    { path: { project_id: projectId }, query: { page: 1, size: 25 } },
    { retry: false },
  );
}

/** 다시 불러오기 — 이 화면이 읽은 조회를 모두 새로 읽는다 */
export function useDashboardReload(projectId: string) {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({
      predicate: (query) => JSON.stringify(query.queryKey).includes(projectId),
    });
  };
}
