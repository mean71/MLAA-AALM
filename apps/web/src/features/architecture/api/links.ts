import { useQueryClient } from '@tanstack/react-query';

import {
  postTraceLinks,
  postTraceLinksTraceLinkIdEnd,
} from '../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../shared/api/write-headers';

/** 새로 이을 상대 */
export interface LinkTarget {
  id: string;
  version: number;
}

/**
 * 한 기록에서 나가는 연결을 고른 것에 맞춘다 — 끊을 것을 끊고 새것을 잇는다. 기록 저장과 한 번에 묶이지 않으므로 부르는 쪽이 실패를 알린다.
 */
export async function syncLinks(
  fromId: string,
  fromVersion: number,
  kind: '관련' | '근거',
  add: readonly LinkTarget[],
  end: readonly string[],
): Promise<void> {
  for (const linkId of end)
    await postTraceLinksTraceLinkIdEnd({
      headers: writeHeaders(crypto.randomUUID()),
      path: { trace_link_id: linkId },
      body: { base_version: fromVersion },
      throwOnError: true,
    });
  for (const target of add)
    await postTraceLinks({
      headers: writeHeaders(crypto.randomUUID()),
      body: { from_id: fromId, to_id: target.id, to_ver: target.version, kind },
      throwOnError: true,
    });
}

/** 연결을 맞춘 뒤 아키텍처 조회를 다시 읽게 한다 */
export function useStackRefresh() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
