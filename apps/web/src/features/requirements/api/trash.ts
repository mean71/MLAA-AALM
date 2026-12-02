import { useQueries, useQuery } from '@tanstack/react-query';
import { HttpError } from '../../../shared/api/http-error';
import {
  postRecordsRecordIdDelete,
  postRecordsRecordIdRestore,
} from '../../../shared/api/generated/sdk.gen';
import { getProjectsProjectIdRecordsOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import { useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';

/** 휴지통의 기록 — 그 종류에서 휴지통에 있는 것만(옮긴 때 · 옮긴 사람이 실린다), 서버 쪽 쪽 나누기 */
export function useTrash(
  projectId: string,
  kind: '요구' | '요구사항 문서',
  page: number,
  size: 25 | 50 | 100,
  enabled = true,
) {
  return useQuery({
    ...getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind, trash: true, sort: '-trashed_at', page, size },
    }),
    enabled,
  });
}

/** 이 기록들을 가리키는 기록 — 지우기 확인에 수와 목록을 보인다 */
export function useReferrers(recordIds: readonly string[]) {
  return useQueries({
    queries: recordIds.map((id) => ({
      ...qOptions('Q-0023-15', { path: { record_id: id }, query: { page: 1, size: 100 } }),
      retry: false,
    })),
  });
}

/** 지운 뒤 · 복원한 뒤 다시 읽을 것 */
export function useTrashRefresh(projectId: string) {
  return useWriteInvalidation(['post_records_record_id_delete', 'post_records_record_id_restore'], {
    project_id: projectId,
  });
}

/** 건마다의 결과 — 실패한 건은 서버가 준 까닭과 함께 */
export type TrashResult = { id: string; ok: boolean; reason: string | null };

function reasonOf(error: unknown): string | null {
  if (error instanceof HttpError) return error.detail ?? error.title;
  return null;
}

/**
 * 지우기 — 확인은 화면이 한 번 받고, 고른 기록을 하나씩 보낸다(본 버전과 함께).
 * 승인된 적이 없는 기록은 휴지통으로 간다. 건마다 성공 · 실패를 돌려준다(하나가 실패해도 나머지는 보낸다).
 */
export async function deleteRecords(
  rows: ReadonlyArray<{ id: string; version: number }>,
): Promise<TrashResult[]> {
  const results: TrashResult[] = [];
  for (const row of rows) {
    try {
      await postRecordsRecordIdDelete({
        headers: writeHeaders(crypto.randomUUID()),
        path: { record_id: row.id },
        body: { base_version: row.version },
        throwOnError: true,
      });
      results.push({ id: row.id, ok: true, reason: null });
    } catch (error) {
      results.push({ id: row.id, ok: false, reason: reasonOf(error) });
    }
  }
  return results;
}

/** 복원 — 휴지통에서 꺼낸다(버전은 그대로). 되돌릴 수 있는 일이라 확인을 묻지 않는다 */
export async function restoreRecord(id: string, version: number): Promise<void> {
  await postRecordsRecordIdRestore({
    headers: writeHeaders(crypto.randomUUID()),
    path: { record_id: id },
    body: { base_version: version },
    throwOnError: true,
  });
}
