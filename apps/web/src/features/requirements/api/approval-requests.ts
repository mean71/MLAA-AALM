import { useQuery } from '@tanstack/react-query';
import { postRecordsRecordIdApprovalRequests } from '../../../shared/api/generated/sdk.gen';
import type { ApprovalRequestItem } from '../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';

export type ApprovalRequest = ApprovalRequestItem;

/**
 * 결재할 일 — 이 프로젝트의 열린 결재 요청 가운데 내가 승인할 수 있는 것(서버가 거른다).
 * 승인 권한이 없으면 빈 목록이 온다.
 */
export function useApprovalRequests(
  projectId: string,
  page: number,
  size: 25 | 50 | 100,
  enabled = true,
) {
  return useQuery({
    ...qOptions('Q-0019-01', 'get_projects_project_id_approval_requests', {
      path: { project_id: projectId },
      query: { page, size },
    }),
    enabled,
    retry: false,
  });
}

/**
 * 기록 하나의 열린 결재 요청 — 지금 버전에 걸린 것만(서버가 거른다). 승인 권한과 무관하게
 * 그 기록을 볼 수 있으면 읽으므로, 올린 사람이 새로 고쳐도 자기 요청을 본다.
 */
export function useRecordApprovalRequests(recordId: string, enabled = true) {
  return useQuery({
    ...qOptions('Q-0019-01', 'get_records_record_id_approval_requests', {
      path: { record_id: recordId },
    }),
    enabled,
    retry: false,
  });
}

/** 결재 요청 올리기 — 승인받을 버전은 지금 버전이어야 한다(다르면 409) */
export async function requestApproval(
  recordId: string,
  targetVersion: number,
  requestKey: string,
): Promise<ApprovalRequest> {
  const { data } = await postRecordsRecordIdApprovalRequests({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: { target_version: targetVersion },
    throwOnError: true,
  });
  return data;
}

export function useApprovalRequestRefresh(projectId: string) {
  return useWriteInvalidation(['post_records_record_id_approval_requests'], {
    project_id: projectId,
  });
}

/** 내 계정 — 껍데기가 이미 읽었으므로 이 부품이 붙을 때 다시 읽지 않는다 */
export function useMeSeen() {
  return useQuery({ ...qOptions('Q-0019-18', undefined), refetchOnMount: false, retry: false })
    .data;
}
