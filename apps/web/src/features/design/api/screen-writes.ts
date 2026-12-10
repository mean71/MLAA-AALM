/** 화면 · 화면 설계서 쓰기 — 공통 기록 쓰기 위의 얇은 층. 승인된 적이 있는 기록은 변경 요청으로 올린다 */
import { useQuery } from '@tanstack/react-query';

import { getProjectsProjectIdRecords } from '../../../shared/api/generated/sdk.gen';
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { proposeChange } from '../../change';
import { createRecord, readLatestRecord, saveRecord } from '../../foundation/records';
import { valuesOf, type FieldValues } from '../../foundation/records';
import { snapshotOf } from '../../foundation/records';
import { lineChanges } from '../model/screen-write';

export interface ScreenChoice {
  id: string;
  no: string;
  title: string;
}

/** 화면 고를 거리 — 프로젝트의 화면 전부(100개씩, 많아도 20번까지). 편집 패널을 열 때만 읽는다 */
export function useScreenChoices(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['screen-choices', projectId],
    enabled,
    staleTime: 0,
    retry: false,
    queryFn: async (): Promise<ScreenChoice[]> => {
      const found: ScreenChoice[] = [];
      for (let page = 1; page <= 20; page += 1) {
        const { data } = await getProjectsProjectIdRecords({
          path: { project_id: projectId },
          query: { kind: '화면', sort: 'no', page, size: 100 },
          throwOnError: true,
        });
        for (const row of data.items) {
          const extNo = valuesOf(row)['scr.ext_no'];
          found.push({
            id: row.id,
            no: typeof extNo === 'string' ? extNo : '',
            title: row.title ?? '',
          });
        }
        if (page * 100 >= data.total) break;
      }
      return found;
    },
  });
}

export interface WriteMore {
  requestKey: string;
  /** 변경 요청으로 올릴 때의 이유 */
  reason: string;
}

export type WriteOutcome =
  { kind: 'saved'; recordId: string } | { kind: 'proposed'; changeRequestId: string };

/** 승인된 적이 있는 기록인가 — 있으면 바로 고치지 않고 변경 요청으로 */
export function needsRequest(record: RecordView | undefined): boolean {
  return record?.approved_version !== undefined && record.approved_version !== null;
}

/**
 * 화면 설계서를 새 값 묶음으로 쓴다. 설계서가 아직 없으면 그 화면에 붙여 만든다.
 * 승인된 적이 있으면 바뀐 줄만 변경 요청으로 올린다.
 */
export async function writeDesign(
  projectId: string,
  screen: { id: string; title: string },
  base: RecordView | undefined,
  values: FieldValues,
  more: WriteMore,
): Promise<WriteOutcome> {
  if (!base) {
    const made = await createRecord(
      projectId,
      '화면 설계서',
      {
        title: `${screen.title} 화면 설계`.slice(0, 500),
        values: { ...values, 'sds.screen': screen.id },
      },
      more.requestKey,
    );
    return { kind: 'saved', recordId: made.id };
  }
  if (needsRequest(base)) {
    const changes = lineChanges(valuesOf(base), values);
    const id = await proposeChange(
      projectId,
      {
        target_id: base.id,
        seen_ver: base.version,
        changes: changes as Parameters<typeof proposeChange>[1]['changes'],
      },
      more.reason,
      more.requestKey,
    );
    return { kind: 'proposed', changeRequestId: id };
  }
  const before = snapshotOf(base);
  await saveRecord(base.id, base.version, { title: before.title, values }, before, more.requestKey);
  return { kind: 'saved', recordId: base.id };
}

/** 화면 기록 만들기 · 고치기 */
export async function writeScreen(
  projectId: string,
  base: RecordView | undefined,
  title: string,
  values: FieldValues,
  more: WriteMore,
): Promise<WriteOutcome> {
  if (!base) {
    const made = await createRecord(projectId, '화면', { title, values }, more.requestKey);
    return { kind: 'saved', recordId: made.id };
  }
  const before = snapshotOf(base);
  if (needsRequest(base)) {
    const keys = new Set([...Object.keys(before.values), ...Object.keys(values)]);
    const changes = [...keys]
      .filter((key) => JSON.stringify(before.values[key]) !== JSON.stringify(values[key]))
      .map((field) => ({ path: { field }, new_value: values[field] ?? null }));
    if (title !== before.title) changes.push({ path: { field: 'title' }, new_value: title });
    const id = await proposeChange(
      projectId,
      {
        target_id: base.id,
        seen_ver: base.version,
        changes: changes as Parameters<typeof proposeChange>[1]['changes'],
      },
      more.reason,
      more.requestKey,
    );
    return { kind: 'proposed', changeRequestId: id };
  }
  await saveRecord(base.id, base.version, { title, values }, before, more.requestKey);
  return { kind: 'saved', recordId: base.id };
}

/** 지금 판 읽기 — 저장 충돌 때 */
export async function latestRecord(recordId: string): Promise<RecordView> {
  return (await readLatestRecord(recordId)) as RecordView;
}
