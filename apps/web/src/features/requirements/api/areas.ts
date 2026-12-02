import { useQuery } from '@tanstack/react-query';
import { qOptions, READ_CALLS } from '../../../shared/api/queries.generated';
import {
  postProjectsProjectIdRecords,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../shared/api/write-headers';

import {
  areaFields,
  readAreaValues,
  type AreaDraft,
  type AreaItem,
  type AreaUse,
} from '../model/areas';

export async function saveArea(
  area: AreaItem,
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

/** 프로젝트의 모든 기능 영역을 읽는다(평면 목록) — use를 주면 그 쓰임의 영역만 */
export async function listAreas(projectId: string, use?: AreaUse): Promise<AreaItem[]> {
  const items: AreaItem[] = [];
  for (let page = 1; ; page += 1) {
    const { data } = await READ_CALLS['Q-0023-10']({
      path: { project_id: projectId },
      query: use ? { use, page, size: 100 } : { include_discarded: true, page, size: 100 },
      throwOnError: true,
    });
    items.push(...data.items);
    if (items.length >= data.total || data.items.length === 0) return items;
  }
}

/** 기능 영역 만들기 — 번호는 서버가 매긴다 */
export async function createArea(
  projectId: string,
  draft: AreaDraft,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdRecords({
    path: { project_id: projectId },
    headers: writeHeaders(requestKey),
    body: { kind: '요구사항 문서', title: draft.name.trim(), field_values: areaFields(draft) },
    throwOnError: true,
  });
  if (!data.id) throw new Error('만든 기능 영역의 ID가 응답에 없습니다');
  return data.id;
}
/** 전체 쪽을 합친 목록은 첫 쪽 조회와 캐시를 나눈다. */
export const areaQueryKey = (projectId: string, use?: AreaUse) =>
  [
    ...qOptions('Q-0023-10', {
      path: { project_id: projectId },
      query: use ? { use, size: 100 } : { include_discarded: true, size: 100 },
    }).queryKey,
    { allPages: true },
  ] as const;
export function useAreas(projectId: string, enabled = true, use?: AreaUse) {
  return useQuery({
    queryKey: areaQueryKey(projectId, use),
    queryFn: () => listAreas(projectId, use),
    enabled,
  });
}
