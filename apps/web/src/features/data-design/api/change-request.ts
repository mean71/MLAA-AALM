import { postProjectsProjectIdChangeRequests } from '../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../shared/api/write-headers';

import type { ProposedField } from '../model/change-request';

/**
 * 승인된 테이블 · 컬럼의 바뀜을 변경 요청 한 건으로 올린다 — 대상은 바뀐 기록마다 하나(내가 본 버전과 바뀌는 칸).
 * 승인되기 전에는 기록이 그대로다. 올린 변경 요청의 ID를 돌려준다.
 */
export async function proposeDesignChange(
  projectId: string,
  targets: { target_id: string; seen_ver: number; changes: ProposedField[] }[],
  reason: string,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdChangeRequests({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      targets: targets as Parameters<
        typeof postProjectsProjectIdChangeRequests
      >[0]['body']['targets'],
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    },
    throwOnError: true,
  });
  if (!data.id) throw new Error('올린 변경 요청의 ID가 응답에 없다');
  return data.id;
}
