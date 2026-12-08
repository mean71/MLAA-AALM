import type { FieldValuesReq } from '../../../shared/api/generated/types.gen';

/**
 * 요구 목록의 묶기 — 분류 목차(기능은 기능 영역마다, 비기능 · 분류 미정은 분류마다) · 분류 · 기능 영역.
 * 묶어도 소속은 바뀌지 않고 줄 차례와 묶음 머리만 바뀐다. 쪽을 나눠 받으므로 줄 차례는 서버 정렬이 묶음끼리 붙인다.
 */
export const GROUPINGS = [
  ['toc', '분류 목차'],
  ['class', '분류'],
  ['area', '기능 영역'],
] as const;
export type Grouping = (typeof GROUPINGS)[number][0];

export function readGrouping(value: string | null): Grouping {
  return GROUPINGS.find(([key]) => key === value)?.[0] ?? 'toc';
}

/** 서버 정렬 — 묶음 열을 앞에 두고 고른 정렬은 묶음 안의 차례가 된다 */
export function groupedSort(grouping: Grouping, sort: string): string {
  const head =
    grouping === 'toc' ? 'req.class,req.group' : grouping === 'class' ? 'req.class' : 'req.group';
  return `${head},${sort}`;
}

/** 줄의 묶음 열쇠 — `class:<분류>`(빈 분류는 `class:`) · `area:<영역 ID>` · `fa:<영역 ID>`(분류 목차의 기능 마디) */
export function groupKey(grouping: Grouping, values: Partial<FieldValuesReq>): string {
  const kind = values['req.class'] ?? '';
  const area = values['req.group'] ?? '';
  if (grouping === 'class') return 'class:' + kind;
  if (grouping === 'area') return 'area:' + area;
  return kind === '기능' ? 'fa:' + area : 'class:' + kind;
}

/** 묶음 수를 셀 때 목록 조건에 더할 거르기 — 분류가 빈 묶음은 거를 수 없어 전체에서 뺀다 */
export function groupFilter(
  key: string,
): { class?: '기능' | '비기능'; area_id?: string } | 'unclassified' {
  const [kind, value = ''] = key.split(/:(.*)/s);
  if (kind === 'area') return { area_id: value };
  if (kind === 'fa') return { class: '기능', area_id: value };
  if (value === '기능' || value === '비기능') return { class: value };
  return 'unclassified';
}

/** 묶음 머리의 이름 */
export function groupName(key: string, areaTitle: (id: string) => string | undefined): string {
  const filter = groupFilter(key);
  if (filter === 'unclassified') return '분류 미정';
  if (filter.area_id !== undefined) return areaTitle(filter.area_id) ?? '기능 영역 미정';
  return filter.class ?? '분류 미정';
}
