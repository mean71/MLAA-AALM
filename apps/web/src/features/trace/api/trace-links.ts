import {
  postTraceLinks,
  postTraceLinksTraceLinkIdEnd,
} from '../../../shared/api/generated/sdk.gen';
import type { PostTraceLinksData } from '../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../shared/api/invalidation';
import { writeHeaders } from '../../../shared/api/write-headers';

export type TraceKind = NonNullable<PostTraceLinksData['body']['kind']>;

/** 사람이 잇는 링크 — 두 끝의 지금 버전을 함께 보낸다(본 버전이 지금과 다르면 서버가 409) */
export async function createTraceLink(
  link: {
    fromId: string;
    fromVer: number;
    toId: string;
    toVer: number;
    kind: TraceKind;
    /** 대상 조항 — 결정 사이의 대체 · 보완에서 상대 결정의 조항 번호(결정 전체면 비운다) */
    toClause?: string;
  },
  requestKey: string,
): Promise<void> {
  await postTraceLinks({
    headers: writeHeaders(requestKey),
    body: {
      from_id: link.fromId,
      from_ver: link.fromVer,
      to_id: link.toId,
      to_ver: link.toVer,
      kind: link.kind,
      ...(link.toClause ? { to_clause: link.toClause } : {}),
    },
    throwOnError: true,
  });
}

/** 링크 끊기 — 출발 기록의 내가 본 버전을 보낸다. 끊은 링크는 지우지 않고 남는다 */
export async function endTraceLink(
  linkId: string,
  fromVersion: number,
  requestKey: string,
): Promise<void> {
  await postTraceLinksTraceLinkIdEnd({
    headers: writeHeaders(requestKey),
    path: { trace_link_id: linkId },
    body: { base_version: fromVersion },
    throwOnError: true,
  });
}

export function useTraceRefresh() {
  return useWriteInvalidation(['post_trace_links', 'post_trace_links_trace_link_id_end']);
}
