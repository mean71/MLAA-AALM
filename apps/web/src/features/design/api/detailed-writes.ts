/** 상세 설계 쓰기 — 공통 기록 쓰기 위의 얇은 층. 승인된 적이 있는 기록은 변경 요청으로 올린다 */
import { useQuery } from '@tanstack/react-query';

import { getProjectsProjectIdRecords } from '../../../shared/api/generated/sdk.gen';
import type {
  GetProjectsProjectIdRecordsData,
  RecordView,
} from '../../../shared/api/generated/types.gen';
import { proposeChange } from '../../change';
import { createRecord, saveRecord, snapshotOf, type RecordKind } from '../../foundation/records';
import { changesOf, type Values } from '../model/detailed-write';

type ListKind = NonNullable<NonNullable<GetProjectsProjectIdRecordsData['query']>['kind']>;

/** 고를 거리 — 그 종류의 기록 전부(100개씩, 많아도 20번까지). 편집 패널 · 경로 계산 때만 읽는다 */
export function useAllRecords(projectId: string, kind: ListKind, enabled = true) {
  return useQuery({
    queryKey: ['detailed-choices', projectId, kind],
    enabled,
    staleTime: 0,
    retry: false,
    queryFn: async (): Promise<RecordView[]> => {
      const found: RecordView[] = [];
      for (let page = 1; page <= 20; page += 1) {
        const { data } = await getProjectsProjectIdRecords({
          path: { project_id: projectId },
          query: { kind, sort: 'no', page, size: 100 },
          throwOnError: true,
        });
        found.push(...data.items);
        if (page * 100 >= data.total) break;
      }
      return found;
    },
  });
}

/** 승인된 적이 있는 기록인가 — 있으면 바로 고치지 않고 변경 요청으로 */
export function needsRequest(record: RecordView | undefined): boolean {
  return record?.approved_version !== undefined && record.approved_version !== null;
}

export interface Written {
  title: string;
  description?: string;
  values: Values;
}

export type WriteOutcome = { kind: 'saved'; recordId: string } | { kind: 'proposed' };

export async function writeDetail(
  projectId: string,
  kind: RecordKind,
  base: RecordView | undefined,
  next: Written,
  more: { requestKey: string; reason: string },
): Promise<WriteOutcome> {
  if (!base) {
    const made = await createRecord(projectId, kind, next, more.requestKey);
    return { kind: 'saved', recordId: made.id };
  }
  const before = snapshotOf(base);
  if (needsRequest(base)) {
    const changes = changesOf(before.values, next.values);
    if (next.title !== before.title)
      changes.push({ path: { field: 'title' }, new_value: next.title });
    // 설명 칸은 변경 요청이 담지 못한다 — 화면이 승인본에서는 고치지 못하게 둔다
    await proposeChange(
      projectId,
      {
        target_id: base.id,
        seen_ver: base.version,
        changes: changes as Parameters<typeof proposeChange>[1]['changes'],
      },
      more.reason,
      more.requestKey,
    );
    return { kind: 'proposed' };
  }
  await saveRecord(
    base.id,
    base.version,
    { ...next, description: next.description ?? before.description },
    before,
    more.requestKey,
  );
  return { kind: 'saved', recordId: base.id };
}
