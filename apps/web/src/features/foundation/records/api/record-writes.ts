import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { HttpError } from '../../../../shared/api/http-error';
import {
  getRecordsRecordId,
  postProjectsProjectIdRecords,
  postRecordsRecordIdDelete,
  postRecordsRecordIdRestore,
  postRecordsRecordIdRevert,
  putRecordsRecordId,
} from '../../../../shared/api/generated/sdk.gen';
import { getProjectsProjectIdRecordsOptions } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import type {
  GetProjectsProjectIdRecordsData,
  PostProjectsProjectIdRecordsData,
} from '../../../../shared/api/generated/types.gen';
import { shouldInvalidate, useWriteInvalidation } from '../../../../shared/api/invalidation';
import { qOptions } from '../../../../shared/api/queries.generated';
import { writeHeaders } from '../../../../shared/api/write-headers';
import type { RecordSnapshot } from '../model/record-draft';

/** 기록 종류(계약의 값) */
export type RecordKind = PostProjectsProjectIdRecordsData['body']['kind'];
/** 목록 조회가 받는 종류 */
type ListKind = NonNullable<NonNullable<GetProjectsProjectIdRecordsData['query']>['kind']>;

/** 설명 칸 — 비우면 보내지 않는다(만들기) · 바뀌었을 때만 보낸다(고치기) */
function descriptionPart(description: string | undefined) {
  const text = description?.trim();
  return text ? { description: text } : {};
}

/** 기록 만들기 — 버전 1, 번호는 서버가 매긴다. 요청 번호는 다시 보낼 때 같은 값을 넘긴다 */
export async function createRecord(
  projectId: string,
  kind: RecordKind,
  draft: RecordSnapshot,
  requestKey: string,
): Promise<{ id: string; version: number }> {
  const { data } = await postProjectsProjectIdRecords({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      kind,
      title: draft.title.trim(),
      field_values: draft.values,
      ...descriptionPart(draft.description),
    },
    throwOnError: true,
  });
  if (!data.id) throw new Error('만든 기록의 ID가 응답에 없다');
  return { id: data.id, version: data.version ?? 1 };
}

/**
 * 기록 고치기 — 덮어쓰지 않고 새 버전이 된다. 내가 연 버전(baseVersion)을 함께 보낸다:
 * 그 사이 다른 저장이 있었으면 서버가 409(version_conflict)로 거부한다.
 */
export async function saveRecord(
  recordId: string,
  baseVersion: number,
  draft: RecordSnapshot,
  before: RecordSnapshot,
  requestKey: string,
): Promise<{ version: number }> {
  const description = draft.description?.trim() ?? '';
  const { data } = await putRecordsRecordId({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: {
      base_version: baseVersion,
      title: draft.title.trim(),
      field_values: draft.values,
      ...(description !== (before.description ?? '') ? { description: description || null } : {}),
    },
    throwOnError: true,
  });
  return { version: data.version ?? baseVersion + 1 };
}

/** 기록의 지금 판 — 저장 충돌 때 서버에서 무엇이 바뀌었는지 보려고 읽는다 */
export async function readLatestRecord(recordId: string) {
  const { data } = await getRecordsRecordId({
    path: { record_id: recordId },
    throwOnError: true,
  });
  return data;
}

/** 쓴 뒤 다시 읽을 것 — 그 프로젝트의 목록 · 기록 */
export function useRecordWriteRefresh(projectId: string) {
  return useWriteInvalidation(
    [
      'post_projects_project_id_records',
      'put_records_record_id',
      'post_records_record_id_delete',
      'post_records_record_id_restore',
      'post_records_record_id_revert',
    ],
    { project_id: projectId },
  );
}

/** 휴지통의 기록 — 그 종류에서 휴지통에 있는 것만(옮긴 때 · 옮긴 사람이 실린다), 서버 쪽 쪽 나누기 */
export function useTrash(
  projectId: string,
  kind: ListKind,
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

const TRASH_WRITES = ['post_records_record_id_delete', 'post_records_record_id_restore'] as const;

/**
 * 지운 뒤 · 복원한 뒤 다시 읽을 것. 방금 지운 기록(gone)을 가리키는 조회는 낡았다고만 표시하고 다시 부르지 않는다 —
 * 그 상세가 화면에서 내려가기 전에 다시 읽으면 사라진 기록을 불러 「찾을 수 없습니다」가 난다.
 */
export function useTrashRefresh(projectId: string) {
  const client = useQueryClient();
  return async (gone: readonly string[] = []) => {
    const ofGone = (key: readonly unknown[]) => {
      const id = (key[0] as { path?: Record<string, string> } | undefined)?.path?.record_id;
      return !!id && gone.includes(id);
    };
    const touched = (key: readonly unknown[]) =>
      shouldInvalidate(key, TRASH_WRITES, { project_id: projectId });
    await client.invalidateQueries({
      predicate: (query) => touched(query.queryKey) && ofGone(query.queryKey),
      refetchType: 'none',
    });
    await client.invalidateQueries({
      predicate: (query) => touched(query.queryKey) && !ofGone(query.queryKey),
    });
  };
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

/** 이 버전으로 되돌리기 — 지난 버전의 내용으로 새 버전을 만든다(사이 버전은 그대로). 새 버전 번호를 돌려준다 */
export async function revertRecord(
  id: string,
  baseVersion: number,
  toVersion: number,
  requestKey: string,
): Promise<number | undefined> {
  const { data } = await postRecordsRecordIdRevert({
    headers: writeHeaders(requestKey),
    path: { record_id: id },
    body: { base_version: baseVersion, to_version: toVersion },
    throwOnError: true,
  });
  return data.version;
}
