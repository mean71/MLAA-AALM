import type {
  ArchitectureStack,
  TechStackItem,
  TechStackSelection,
} from '../../../shared/api/generated/types.gen';
import {
  BODY_KEY,
  type FieldScreen,
  type FieldValues,
  type KindScreen,
} from '../../foundation/records';

export const SELECTION_STATES = ['정함', '조건부', '미정', '해당 없음'] as const;
const PINS = ['정확히', '범위', '잠금 파일'] as const;

/** 근거 결정 고르기의 줄 배열 이름 — 값 묶음이 아니라 추적 링크로 저장한다 */
export const DECISION_LINES = 'ui.dec';
export const LINK_FIELD = 'rec';

export const TECH_IDS = {
  item: 'PG-DSN-05:f-item',
  app: 'PG-DSN-05:f-app',
  state: 'PG-DSN-05:f-st',
  why: 'PG-DSN-05:f-nawhy',
  name: 'PG-DSN-05:f-name',
  description: 'PG-DSN-05:f-desc',
  version: 'PG-DSN-05:f-ver',
  pin: 'PG-DSN-05:f-pin',
  eol: 'PG-DSN-05:f-eol',
  license: 'PG-DSN-05:f-lic',
  decisions: 'PG-DSN-05:f-dec',
  save: 'PG-DSN-05:b-save',
  cancel: 'PG-DSN-05:b-cancel',
} as const;

/** 표준 항목 하나와 그 묶음 이름 */
export interface CatalogEntry {
  group: string;
  item: TechStackItem;
}

export function catalogOf(stack: ArchitectureStack): Map<string, CatalogEntry> {
  const entries = new Map<string, CatalogEntry>();
  for (const group of stack.groups)
    for (const item of group.items) entries.set(item.id, { group: group.name, item });
  return entries;
}

/** 기술 선택의 칸 */
export function techFields(names: ReadonlyMap<string, string> = new Map()): FieldScreen[] {
  const name = (value: unknown) => names.get(String(value)) ?? '이름을 모르는 것';
  return [
    {
      key: 'ael.std_item',
      label: '표준 항목',
      type: 'id',
      format: name,
      hint: '비우면 「그 밖의 기술 선택」',
      designId: TECH_IDS.item,
    },
    {
      key: 'ael.parent',
      label: '적용 앱',
      type: 'id',
      format: name,
      hint: '비우면 프로젝트 전체',
      designId: TECH_IDS.app,
    },
    {
      key: 'ael.sel_state',
      label: '상태',
      type: 'code',
      options: SELECTION_STATES,
      required: true,
      designId: TECH_IDS.state,
    },
    {
      key: 'ael.na_reason',
      label: '해당 없음의 까닭',
      type: 'text',
      multiline: true,
      required: true,
      max: 20000,
      hint: '왜 두지 않는지',
      designId: TECH_IDS.why,
    },
    {
      key: 'ael.tech_ver',
      label: '버전',
      type: 'text',
      max: 100,
      designId: TECH_IDS.version,
    },
    {
      key: 'ael.pin',
      label: '버전 고정 방식',
      type: 'code',
      options: PINS,
      designId: TECH_IDS.pin,
    },
    {
      key: 'ael.eol',
      label: '지원 종료일',
      type: 'date',
      designId: TECH_IDS.eol,
    },
    {
      key: 'ael.license',
      label: '라이선스',
      type: 'text',
      max: 200,
      designId: TECH_IDS.license,
    },
  ];
}

export function techScreen(names: ReadonlyMap<string, string>): KindScreen {
  return {
    kind: '아키텍처 요소',
    noun: '기술 선택',
    fields: techFields(names),
    peekFields: [],
    detailFields: [BODY_KEY],
    lineArrays: [
      {
        name: DECISION_LINES,
        label: '근거 결정',
        columns: [],
        emptyText: '결정 기록이 아직 없습니다',
        pick: { field: LINK_FIELD, designId: TECH_IDS.decisions },
      },
    ],
  };
}

/** 지금 값에서 보이는 칸 */
export function techShows(
  key: string,
  values: FieldValues,
  catalog: ReadonlyMap<string, CatalogEntry>,
): boolean {
  const state = values['ael.sel_state'];
  if (key === 'ael.na_reason') return state === '해당 없음';
  if (['ael.tech_ver', 'ael.eol', 'ael.license'].includes(key)) return state !== '해당 없음';
  if (key === 'ael.pin')
    return (
      state !== '해당 없음' &&
      !!catalog.get(String(values['ael.std_item'] ?? ''))?.item.version_required
    );
  return true;
}

/** 저장할 값 묶음 — 숨은 칸과 화면에만 있는 줄 배열은 버리고, 화면이 다루지 않는 칸(단계 · 아이콘)은 그대로 둔다 */
export function techValues(
  values: FieldValues,
  catalog: ReadonlyMap<string, CatalogEntry>,
): FieldValues {
  const next: FieldValues = { 'ael.kind': '기술', 'ael.phase': values['ael.phase'] ?? '목표' };
  for (const { key } of techFields())
    if (values[key] !== undefined && values[key] !== '' && techShows(key, values, catalog))
      next[key] = values[key];
  for (const key of ['ael.stage', 'ael.icon'])
    if (values[key] !== undefined) next[key] = values[key];
  return next;
}

/** 기록의 값으로 되돌린 처음 값 */
export function techInitial(selection: TechStackSelection): FieldValues {
  const pairs: Array<[string, unknown]> = [
    ['ael.phase', selection.phase],
    ['ael.std_item', selection.std_item],
    ['ael.parent', selection.app_id],
    ['ael.sel_state', selection.sel_state],
    ['ael.na_reason', selection.na_reason],
    ['ael.tech_ver', selection.tech_ver],
    ['ael.pin', selection.pin],
    ['ael.eol', selection.eol],
    ['ael.license', selection.license],
    ['ael.stage', selection.stage],
    ['ael.icon', selection.icon],
  ];
  const values: FieldValues = Object.fromEntries(pairs.filter(([, value]) => value !== undefined));
  values[DECISION_LINES] = selection.decisions
    .filter((basis) => basis.endable)
    .map((basis) => ({ [LINK_FIELD]: basis.id, client_line_key: 'k-' + basis.id }));
  return values;
}

/** 고른 줄 배열에서 상대 ID만 */
export function picked(values: FieldValues, name: string): string[] {
  const lines = values[name];
  return Array.isArray(lines)
    ? lines.map((line) => String((line as Record<string, unknown>)[LINK_FIELD]))
    : [];
}

/** 같은 앱의 같은 표준 항목에 이미 있는 선택 — 막지 않고 알린다 */
export function sameItem(
  selections: readonly TechStackSelection[],
  values: FieldValues,
  selfId: string | undefined,
): TechStackSelection[] {
  const item = values['ael.std_item'];
  if (!item) return [];
  return selections.filter(
    (other) =>
      other.id !== selfId &&
      other.std_item === item &&
      (other.app_id ?? '') === String(values['ael.parent'] ?? ''),
  );
}

/** 요소에 고른 기술의 이름 — 「이름 버전」을 가운뎃점으로. 고른 것이 없으면 undefined */
export function chosenTech(
  stack: ArchitectureStack | undefined,
  elementId: string,
): string | undefined {
  const names = (stack?.selections ?? [])
    .filter((selection) => selection.used_by.some((used) => used.id === elementId))
    .map((selection) =>
      selection.tech_ver ? `${selection.name} ${selection.tech_ver}` : selection.name,
    );
  return names.length ? names.join(' · ') : undefined;
}
