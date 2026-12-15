import { postReports } from '../../../../shared/api/generated/sdk.gen';
import type { ReportSubmit, ReportSubmitted } from '../../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';

/**
 * 문제 보고를 보낸다 — 요청 번호(본문의 request_id)가 보고 ID가 된다.
 * 같은 번호로 다시 보내면 서버가 처음 것과 같은 답을 한다(새 줄 없음).
 */
export async function submitReport(body: ReportSubmit): Promise<ReportSubmitted> {
  const result = await postReports({
    headers: writeHeaders(body.request_id),
    body,
    throwOnError: true,
  });
  return result.data;
}
