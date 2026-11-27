import {
  getProjectsProjectIdRecords,
  postProjectsProjectIdRecords,
} from '../../../shared/api/generated/sdk.gen';
import type { FieldValuesRg, RecordView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { writeHeaders } from '../../../shared/api/write-headers';
import { fieldValuesOf } from './requirements';

export const areaQueryKey = (projectId: string) => ['requirement-areas', projectId] as const;

/** 번호 계산과 고르기에 쓸 프로젝트의 모든 기능 영역을 읽는다. */
export async function listAreas(projectId: string): Promise<RecordView[]> {
  const items: RecordView[] = [];
  for (let page = 1; ; page += 1) {
    const { data } = await getProjectsProjectIdRecords({
      path: { project_id: projectId },
      query: { kind: '요구사항 문서', page, size: 100 },
      throwOnError: true,
    });
    items.push(...data.items);
    if (items.length >= data.total || data.items.length === 0) return items;
  }
}

export function nextAreaNumber(areas: readonly RecordView[]): string {
  const max = areas.reduce((highest, area) => {
    const values = fieldValuesOf(area) as Partial<FieldValuesRg> | undefined;
    const value = values?.['rg.no'] ?? area.no;
    const number = Number(/(\d+)$/.exec(value)?.[1] ?? 0);
    return Math.max(highest, number);
  }, 0);
  return 'RG-' + String(max + 1).padStart(4, '0');
}

/** 번호 충돌이면 목록을 새로 읽어 한 번만 다시 보낸다. */
export async function createArea(projectId: string, name: string): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const areas = await listAreas(projectId);
    try {
      const { data } = await postProjectsProjectIdRecords({
        path: { project_id: projectId },
        headers: writeHeaders(crypto.randomUUID()),
        body: {
          kind: '요구사항 문서',
          title: name.trim(),
          field_values: { 'rg.no': nextAreaNumber(areas), 'rg.status': '후보' },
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
