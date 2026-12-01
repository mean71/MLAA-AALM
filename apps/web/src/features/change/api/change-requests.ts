import {
  postChangeRequestsChangeRequestIdApply,
  postChangeRequestsChangeRequestIdReject,
  postProjectsProjectIdChangeRequests,
} from '../../../shared/api/generated/sdk.gen';

import { useQ } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';

import { approveWithPasskey } from '../../foundation/auth';
import { asChangeRequest, resubmitValues, type ChangeTarget } from '../model/change-requests';

/** 변경 요청 올리기 — 승인된 기록은 직접 고치지 않고 바꾸려는 칸을 요청으로 올린다 */
export async function proposeChange(
  projectId: string,
  target: ChangeTarget,
  reason: string,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdChangeRequests({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      targets: [
        { ...target, changes: target.changes.map(({ path, new_value }) => ({ path, new_value })) },
      ],
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    },
    throwOnError: true,
  });
  const id = data.id;
  if (!id) {
    throw new Error('올린 변경 요청의 ID가 응답에 없다');
  }
  return id;
}

/**
 * 승인하고 반영 — 패스키로 본인임을 다시 확인해 승인을 받고, 그 승인으로 대상마다 새 버전을 만든다.
 * 승인은 내가 본 영향 범위(미리보기의 지문)에 묶인다 — 그사이 영향이 바뀌었으면 서버가 409로 막는다.
 */
export async function approveAndApply(
  projectId: string,
  changeRequestId: string,
  requestKey: string,
  impactFingerprint: string,
): Promise<void> {
  const approval = await approveWithPasskey({
    target_kind: '변경 요청',
    target_id: changeRequestId,
    target_version: 1,
    project_id: projectId,
    impact_fingerprint: impactFingerprint,
  });
  await postChangeRequestsChangeRequestIdApply({
    headers: writeHeaders(requestKey),
    path: { change_request_id: changeRequestId },
    body: { approval_id: approval.id },
    throwOnError: true,
  });
}

/** 반려 — 까닭은 선택이다. 적었으면 함께 남긴다 */
export async function rejectChange(
  changeRequestId: string,
  reason: string,
  requestKey: string,
): Promise<void> {
  await postChangeRequestsChangeRequestIdReject({
    headers: writeHeaders(requestKey),
    path: { change_request_id: changeRequestId },
    body: reason.trim() ? { reject_reason: reason.trim() } : {},
    throwOnError: true,
  });
}

/**
 * 다시 올리기의 값 — 낡은 변경 요청을 읽어 그 기록에서 바꾸려던 칸 값을 낸다.
 * 요청이 없으면(보통 열기) 읽지 않는다. 읽는 중이면 loading.
 */
export function useResubmitValues(changeRequestId: string | null, targetId: string) {
  const query = useQ(
    'Q-0023-03',
    { path: { change_request_id: changeRequestId ?? '' } },
    { enabled: !!changeRequestId, retry: false },
  );
  return {
    loading: !!changeRequestId && query.isPending,
    failed: !!changeRequestId && query.isError,
    value: query.data ? resubmitValues(asChangeRequest(query.data), targetId) : null,
  };
}
