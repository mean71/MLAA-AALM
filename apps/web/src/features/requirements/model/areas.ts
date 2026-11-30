import type {
  FieldValuesRgUpdate,
  GetProjectsProjectIdRequirementAreasData,
  GetProjectsProjectIdRequirementAreasResponse,
} from '../../../shared/api/generated/types.gen';

/** 기능 영역 목록의 한 줄(평면) — 보이는 상태 · 공통 표지 · 요구 수는 서버가 계산한다 */
export type AreaItem = GetProjectsProjectIdRequirementAreasResponse['items'][number];
export type AreaUse = NonNullable<
  NonNullable<GetProjectsProjectIdRequirementAreasData['query']>['use']
>;
/** 쓰기로 고르는 상태 — 승인은 사람 승인으로만 */
export type AreaStatus = FieldValuesRgUpdate['rg.status'];
export const AREA_STATUSES: readonly AreaStatus[] = ['후보', '보류', '폐기'];

export function readAreaValues(area: { field_values?: unknown }): Partial<FieldValuesRgUpdate> {
  const values = { ...(area.field_values ?? {}) } as Partial<FieldValuesRgUpdate> & {
    'rg.no'?: unknown;
  };
  // 번호는 서버가 매기는 기록 번호다 — 칸 묶음에 남은 옛 번호는 다시 보내지 않는다
  delete values['rg.no'];
  return values;
}

export interface AreaDraft {
  name: string;
  abbr?: string;
  order?: number;
  status: AreaStatus;
}

/** 고치기에서 칸 묶음을 보내면 묶음 전체가 새 값이라 상태를 늘 함께 싣는다 */
export function areaFields(draft: AreaDraft) {
  return {
    'rg.status': draft.status,
    'rg.abbr': draft.abbr?.trim() || undefined,
    'rg.order': draft.order,
  };
}
