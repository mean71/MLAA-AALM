import { useQueries, useQueryClient } from '@tanstack/react-query';

import { postRecheckTargetsClose } from '../../../shared/api/generated/sdk.gen';
import type { GetProjectsProjectIdRecheckTargetsResponse } from '../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';

/** 재확인 대상 한 줄 — 서버가 주는 모양 */
export type Recheck = NonNullable<GetProjectsProjectIdRecheckTargetsResponse['items']>[number];

/** 계약의 해결 유형 — 고르지 않으면 서버는 열린 것만 준다 */
const CLOSES = ['갱신함', '영향 없음', '보류', '취소'] as const;
/** 한 번에 읽는 줄 수 — 서버 상한 */
const SIZE = 100;
/** 닫힌 것 조회를 동시에 몇 개까지 띄우는가 — 한꺼번에 띄우면 다른 조회가 밀린다 */
const CLOSED_AT_ONCE = 2;

/** 원인 기록 · 영향받은 기록 가운데 하나로 좁힌 조건 */
export interface RecheckWhere {
  cause_rec_id?: string;
  target_id?: string;
}

export interface Rechecks {
  /** 열린 것이 먼저 — 열린 것을 다 읽으면 생기고, 닫힌 것은 읽히는 대로 뒤에 붙는다 */
  items: Recheck[] | undefined;
  /** 서버가 센 열린 수 — 열린 것 조건을 모두 읽어야 생긴다 */
  open: number | undefined;
  /** 전체 수(닫힌 것까지) — 닫힌 것까지 다 읽어야 생긴다 */
  total: number | undefined;
  /** 닫힌 것까지 다 읽음 — 닫힌 수 · 전체 수를 셀 수 있다 */
  complete: boolean;
  /** 한 조건의 줄이 서버 상한을 넘어 앞 줄만 읽음 */
  truncated: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * 재확인 대상 — 조건마다 열린 것과(닫힌 것을 볼 때는) 해결 유형마다 닫힌 것을 서버에 묻는다.
 * 서버는 해결 유형을 고르지 않으면 열린 것만 주므로, 닫힌 수는 해결 유형마다 센 것을 더한다.
 * 닫힌 것 조회는 여럿이라 늦을 수 있다 — 열린 것을 먼저 돌려주고 닫힌 것이 오는 대로 붙인다.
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
  const client = useQueryClient();
  const optionsOf = ({ where, close }: (typeof asks)[number]) =>
    qOptions('Q-0047-02', {
      path: { project_id: projectId },
      query: {
        ...where,
        ...(close ? { close: close as (typeof CLOSES)[number] } : {}),
        page: 1,
        size: SIZE,
      },
    });
  const on = options.enabled !== false && !!projectId;
  const settled = (ask: (typeof asks)[number]) => {
    const state = client.getQueryState(optionsOf(ask).queryKey);
    return state?.status === 'success' || state?.status === 'error';
  };
  // 열린 것을 다 읽은 뒤 닫힌 것을 차례로 — 앞선 닫힌 조회가 끝나야 다음 것을 띄운다(동시에 둘까지)
  const openSettled = asks.every((ask) => ask.close || settled(ask));
  const closedAsks = asks.filter((ask) => ask.close);
  const results = useQueries({
    queries: asks.map((ask) => {
      const order = closedAsks.indexOf(ask);
      const allowed =
        !ask.close ||
        (openSettled &&
          closedAsks.slice(0, Math.max(0, order - CLOSED_AT_ONCE + 1)).every(settled));
      return { ...optionsOf(ask), enabled: on && allowed, retry: false };
    }),
  });
  const failed = results.find((result) => result.isError);
  const refetch = () => results.forEach((result) => void result.refetch());
  // 열린 것 가운데 하나라도 오면 그린다 — 다른 조건(예: 이 기록이 원인인 것)이 늦어도 이미 읽은 줄을 막지 않는다.
  // 모두 와야 하는 것은 수(전체 · 닫힘)뿐이다
  const anyOpen = results.some((result, index) => !asks[index]!.close && result.data);
  if (failed || !anyOpen) {
    return {
      items: undefined,
      open: undefined,
      total: undefined,
      complete: false,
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
    if (!result.data) return;
    const rows = result.data.items ?? [];
    const count = result.data.total ?? rows.length;
    truncated = truncated || count > rows.length;
    total += count;
    if (asks[index]!.close) {
      closed.push(...rows);
    } else {
      open += count;
      opened.push(...rows);
    }
  });
  const complete = results.every((result) => result.data);
  const allOpen = results.every((result, index) => asks[index]!.close || result.data);
  return {
    items: [...opened, ...closed],
    // 열린 수는 열린 것을 모두 읽은 뒤에만 — 일부만 센 수를 보이지 않는다
    open: allOpen ? open : undefined,
    total: complete ? total : undefined,
    complete,
    truncated,
    error: null,
    refetch,
  };
}

/** 원인 기록의 그 버전이 낳은 것만 — 서버는 원인 버전 조건을 받지 않는다 */
export function fromVersion(
  items: readonly Recheck[],
  causeId: string,
  version: number,
): Recheck[] {
  return items.filter((item) => item.cause_rec_id === causeId && item.cause_ver === version);
}

/** 해결 유형 — 계약의 넷. 갱신함은 갱신한 버전, 영향 없음은 이유가 필요하다 */
export type RecheckClose = (typeof CLOSES)[number];
export const RECHECK_CLOSES: readonly RecheckClose[] = CLOSES;

/**
 * 재확인 대상 하나를 닫는다 — 같은 요청 ID로 다시 보내면 서버는 처음 결과를 돌려준다.
 * 닫은 것은 다시 열 수 없다.
 */
export async function closeRecheck(
  input: { id: string; close: RecheckClose; fixVersion?: number; reason?: string },
  requestKey: string,
): Promise<void> {
  await postRecheckTargetsClose({
    headers: writeHeaders(requestKey),
    body: {
      id: input.id,
      close: input.close,
      ...(input.close === '갱신함' && input.fixVersion ? { fix_ver: input.fixVersion } : {}),
      ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
    },
    throwOnError: true,
  });
}

/** 닫기 뒤 다시 읽을 것 — 생성 표의 닫기 연산이 닿는 조회 */
export function useRecheckRefresh(projectId: string) {
  return useWriteInvalidation(['post_recheck_targets_close'], { project_id: projectId });
}
