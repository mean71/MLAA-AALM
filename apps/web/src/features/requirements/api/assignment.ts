import { useQuery } from '@tanstack/react-query';
import { putRecordsRecordIdAssignment } from '../../../shared/api/generated/sdk.gen';
import { useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions, useQ } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';

/** 기록의 담당 — 직접 담당과 보이는 담당(없으면 기능 영역에서 물려받음) */
export function useAssignment(recordId: string) {
  return useQuery({
    ...qOptions('Q-0023-02', 'get_records_record_id_assignment', {
      path: { record_id: recordId },
    }),
    retry: false,
  });
}

export function useAssignmentRefresh(recordId: string) {
  return useWriteInvalidation(['put_records_record_id_assignment'], { record_id: recordId });
}

/** 담당 정하기 · 바꾸기 · 풀기(member null) — 내가 본 지금 담당 줄을 함께 보낸다(다르면 409) */
export async function saveAssignment(
  recordId: string,
  memberId: string | null,
  currentAssignmentId: string | null,
  requestKey: string,
): Promise<void> {
  await putRecordsRecordIdAssignment({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: { member_id: memberId, current_assignment_id: currentAssignmentId },
    throwOnError: true,
  });
}

/** 프로젝트 구성원 — 구성원 ID → 이름(역할마다 여러 줄이 와도 하나) */
export function useMemberNames(projectId: string) {
  const members = useQ('Q-0019-19', { path: { project_id: projectId } }, { retry: false });
  const names = new Map<string, string>();
  for (const row of members.data?.items ?? [])
    if (row.mem_id && !names.has(row.mem_id)) names.set(row.mem_id, row.member_name ?? '');
  return { names, isError: members.isError, refetch: members.refetch };
}
