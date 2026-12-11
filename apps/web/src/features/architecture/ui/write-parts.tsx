import type { ReactNode } from 'react';

import { useRecord } from '../../../shared/api/use-record';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { HttpError } from '../../../shared/api/http-error';

/** 고칠 기록을 읽는 동안 · 못 읽었을 때의 자리 — 읽으면 그 기록을 건네 준다 */
export function WithRecord({
  recordId,
  failure,
  children,
}: {
  /** 없으면 새로 만들기 — 읽지 않고 바로 연다 */
  recordId?: string;
  failure: string;
  children: (record: object | undefined) => ReactNode;
}) {
  const record = useRecord(
    { path: { record_id: recordId ?? '' } },
    { enabled: !!recordId, retry: false, staleTime: 0 },
  );
  if (recordId && record.isError && !record.data)
    return (
      <ErrorState error={record.error} title={failure} onRetry={() => void record.refetch()} />
    );
  if (recordId && !record.data)
    return (
      <div role="status" aria-label="불러오는 중" className="w-full p-4">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  return <>{children(record.data)}</>;
}

/**
 * 저장 전에 화면이 막는 까닭 — 서버가 칸 오류를 돌려준 것처럼 그 칸 아래에 보이게 한다.
 * field는 서버의 오류 경로(/title · /field_values/<칸 키>)
 */
export function fieldProblem(field: string, message: string): HttpError {
  return new HttpError({
    status: 422,
    code: 'value_check_failed',
    title: message,
    // 까닭은 그 칸 아래에 보인다 — 폼 아래에는 같은 글을 되풀이하지 않는다
    detail: '표시한 칸을 확인해 주세요',
    errors: [{ field, code: 'value_check_failed', message }],
    requestId: null,
  });
}
