import { useQueries } from '@tanstack/react-query';

import {
  postTraceLinks,
  postTraceLinksTraceLinkIdEnd,
} from '../../../../shared/api/generated/sdk.gen';
import { getRecordsRecordIdTraceLinksOptions } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import type { RecordView } from '../../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';

export type LinkKind = '관련' | '포함' | '대응';

/** 이어진 한 줄 — 어느 기록에서 어느 기록으로 */
export interface Link {
  id: string;
  from: string;
  to: string;
}

/**
 * 기록마다 나가는 그 종류의 연결을 읽어 모은다. 칸이 가리켜서 생긴 연결은 뺀다(그 칸이 주인).
 * 읽는 수 = 기록 수 — 전용 조회가 생기면 한 번으로 바꾼다.
 */
export function useOutgoingLinks(sources: readonly RecordView[] | undefined, kind: LinkKind) {
  return useQueries({
    queries: (sources ?? []).map((source) =>
      getRecordsRecordIdTraceLinksOptions({
        path: { record_id: source.id },
        query: { direction: 'out' },
      }),
    ),
    combine: (results) => ({
      loading: !sources || results.some((result) => result.isPending),
      failed: results.some((result) => result.isError),
      links: results.flatMap((result) =>
        (result.data?.items ?? [])
          .filter((item) => item.kind === kind && !item.from_field && item.to_id)
          .map((item): Link => ({ id: item.id, from: item.from_id, to: item.to_id ?? '' })),
      ),
    }),
  });
}

export const makeLink = (fromId: string, to: RecordView, kind: LinkKind) =>
  postTraceLinks({
    headers: writeHeaders(crypto.randomUUID()),
    body: { from_id: fromId, to_id: to.id, to_ver: to.version, kind },
    throwOnError: true,
  });

export const endLink = (linkId: string, baseVersion: number) =>
  postTraceLinksTraceLinkIdEnd({
    headers: writeHeaders(crypto.randomUUID()),
    path: { trace_link_id: linkId },
    body: { base_version: baseVersion },
    throwOnError: true,
  });
