import type { FieldValuesRg, RecordView } from '../../../shared/api/generated/types.gen';

import { fieldValuesOf } from './requirements';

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

export function areaFields(draft: AreaDraft) {
  return {
    'rg.abbr': draft.abbr?.trim() || undefined,
    'rg.parent': draft.parent || undefined,
    'rg.order': draft.order,
  };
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
