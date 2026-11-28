import { useQuery } from '@tanstack/react-query';
import { qOptions, READ_CALLS } from '../../../shared/api/queries.generated';
import {
  postProjectsProjectIdRecords,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { writeHeaders } from '../../../shared/api/write-headers';

import { readAreaValues, areaFields, nextAreaNumber, type AreaDraft } from '../model/areas';

export async function saveArea(
  area: RecordView,
  draft: AreaDraft,
  requestKey: string,
): Promise<void> {
  await putRecordsRecordId({
    path: { record_id: area.id },
    headers: writeHeaders(requestKey),
    body: {
      base_version: area.version,
      title: draft.name.trim(),
      field_values: { ...readAreaValues(area), ...areaFields(draft) },
    },
    throwOnError: true,
  });
}

/** 번호 계산과 고르기에 쓸 프로젝트의 모든 기능 영역을 읽는다. */
export async function listAreas(projectId: string): Promise<RecordView[]> {
  const items: RecordView[] = [];
  for (let page = 1; ; page += 1) {
    const { data } = await READ_CALLS['Q-0023-01']({
      path: { project_id: projectId },
      query: { kind: '요구사항 문서', page, size: 100 },
      throwOnError: true,
    });
    items.push(...data.items);
    if (items.length >= data.total || data.items.length === 0) return items;
  }
}

/** 번호 충돌이면 목록을 새로 읽어 한 번만 다시 보낸다. */
export async function createArea(
  projectId: string,
  name: string,
  draft?: AreaDraft,
): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const areas = await listAreas(projectId);
    try {
      const { data } = await postProjectsProjectIdRecords({
        path: { project_id: projectId },
        headers: writeHeaders(crypto.randomUUID()),
        body: {
          kind: '요구사항 문서',
          title: name.trim(),
          field_values: {
            'rg.no': nextAreaNumber(areas),
            'rg.status': '후보',
            ...(draft ? areaFields(draft) : {}),
          },
        },
        throwOnError: true,
      });
      if (!data.id) throw new Error('만든 기능 영역의 ID가 응답에 없습니다');
      return data.id;
    } catch (error) {
      if (
        attempt === 0 &&
        error instanceof HttpError &&
        error.status === 409 &&
        error.code !== 'request_in_progress'
      )
        continue;
      throw error;
    }
  }
  throw new Error('기능 영역을 저장하지 못했습니다');
}
/** 전체 쪽을 합친 목록은 첫 쪽 조회와 캐시를 나눈다. */
export const areaQueryKey = (projectId: string) =>
  [
    ...qOptions('Q-0023-01', {
      path: { project_id: projectId },
      query: { kind: '요구사항 문서', size: 100 },
    }).queryKey,
    { allPages: true },
  ] as const;
export function useAreas(projectId: string, enabled = true) {
  return useQuery({
    queryKey: areaQueryKey(projectId),
    queryFn: () => listAreas(projectId),
    enabled,
  });
}
