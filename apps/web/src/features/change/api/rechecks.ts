import { useQueries } from '@tanstack/react-query';

import type { GetProjectsProjectIdRecheckTargetsResponse } from '../../../shared/api/generated/types.gen';
import { qOptions } from '../../../shared/api/queries.generated';

/** 재확인 대상 한 줄 — 서버가 주는 모양 */
export type Recheck = NonNullable<GetProjectsProjectIdRecheckTargetsResponse['items']>[number];

/** 계약의 해결 유형 — 고르지 않으면 서버는 열린 것만 준다 */
const CLOSES = ['갱신함', '영향 없음', '보류', '취소'] as const;
/** 한 번에 읽는 줄 수 — 서버 상한 */
const SIZE = 100;

/** 원인 기록 · 영향받은 기록 가운데 하나로 좁힌 조건 */
export interface RecheckWhere {
  cause_rec_id?: string;
  target_id?: string;
}

export interface Rechecks {
  /** 열린 것이 먼저 — 읽는 중이면 없음 */
  items: Recheck[] | undefined;
  /** 서버가 센 열린 수 · 전체 수(닫힌 것까지) */
  open: number | undefined;
  total: number | undefined;
  /** 한 조건의 줄이 서버 상한을 넘어 앞 줄만 읽음 */
  truncated: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * 재확인 대상 — 조건마다 열린 것과(닫힌 것을 볼 때는) 해결 유형마다 닫힌 것을 서버에 묻는다.
 * 서버는 해결 유형을 고르지 않으면 열린 것만 주므로, 닫힌 수는 해결 유형마다 센 것을 더한다.
 */
export function useRechecks(
  projectId: string,
  wheres: readonly RecheckWhere[],
  options: { closed?: boolean; enabled?: boolean } = {},
): Rechecks {
  const closes: readonly (string | undefined)[] = options.closed
    ? [undefined, ...CLOSES]
    : [undefined];
  const asks = wheres.flatMap((where) => closes.map((close) => ({ where, close })));
  const results = useQueries({
    queries: asks.map(({ where, close }) => ({
      ...qOptions('Q-0047-02', {
        path: { project_id: projectId },
        query: {
          ...where,
          ...(close ? { close: close as (typeof CLOSES)[number] } : {}),
          page: 1,
          size: SIZE,
        },
      }),
      enabled: options.enabled !== false && !!projectId,
      retry: false,
    })),
  });
  const failed = results.find((result) => result.isError);
  const refetch = () => results.forEach((result) => void result.refetch());
  if (failed || results.some((result) => !result.data)) {
    return {
      items: undefined,
      open: undefined,
      total: undefined,
      truncated: false,
      error: failed?.error ?? null,
      refetch,
    };
  }
  let open = 0;
  let total = 0;
  let truncated = false;
  const opened: Recheck[] = [];
  const closed: Recheck[] = [];
  results.forEach((result, index) => {
    const page = result.data!;
    const rows = page.items ?? [];
    const count = page.total ?? rows.length;
    truncated = truncated || count > rows.length;
    total += count;
    if (asks[index]!.close) {
      closed.push(...rows);
    } else {
      open += count;
      opened.push(...rows);
    }
  });
  return { items: [...opened, ...closed], open, total, truncated, error: null, refetch };
}

/** 원인 기록의 그 버전이 낳은 것만 — 서버는 원인 버전 조건을 받지 않는다 */
export function fromVersion(
  items: readonly Recheck[],
  causeId: string,
  version: number,
): Recheck[] {
  return items.filter((item) => item.cause_rec_id === causeId && item.cause_ver === version);
}
