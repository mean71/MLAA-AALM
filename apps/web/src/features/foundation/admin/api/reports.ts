import { postOpsReportsStatus } from '../../../../shared/api/generated/sdk.gen';
import type { OpsReportStatusChanged } from '../../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { writeHeaders } from '../../../../shared/api/write-headers';
import type { ReportStatus } from '../model/report-handling';

/**
 * 문제 보고의 처리 상태를 바꾼다 — 한 건이든 여러 건이든 한 번에.
 * 이미 그 상태이거나 없는 보고는 바뀌지 않고 수로 돌아온다.
 */
export async function changeReportStatus(
  ids: readonly string[],
  status: ReportStatus,
): Promise<OpsReportStatusChanged> {
  const result = await postOpsReportsStatus({
    headers: writeHeaders(),
    body: { ids: [...ids], status },
    throwOnError: true,
  });
  return result.data;
}

/** 상태를 바꾼 뒤 접수 목록과 건수를 다시 읽는다 — 생성된 무효화 표대로 */
export function useReportRefresh() {
  return useWriteInvalidation(['post_ops_reports_status'], {});
}
