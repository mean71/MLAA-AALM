import {
  getProjectsProjectIdRecords,
  postProjectsProjectIdRecords,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import type { FieldValuesRg, RecordView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { writeHeaders } from '../../../shared/api/write-headers';
import { fieldValuesOf } from './requirements';

export const areaQueryKey = (projectId: string) => ['requirement-areas', projectId] as const;

export function readAreaValues(area: RecordView): Partial<FieldValuesRg> {
  return (fieldValuesOf(area) ?? {}) as Partial<FieldValuesRg>;
}

export interface AreaDraft {
  name: string;
  abbr?: string;
  parent?: string;
  order?: number;
}

export function areaAncestors(areas: readonly RecordView[], parent: string): string[] {
  const result: string[] = [];
  let current = parent;
  while (current && !result.includes(current)) {
    result.push(current);
    current =
      readAreaValues(areas.find((area) => area.id === current) ?? ({} as RecordView))[
        'rg.parent'
      ] ?? '';
  }
  return result;
}

function areaFields(draft: AreaDraft) {
  return {
    'rg.abbr': draft.abbr?.trim() || undefined,
    'rg.parent': draft.parent || undefined,
    'rg.order': draft.order,
  };
}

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
