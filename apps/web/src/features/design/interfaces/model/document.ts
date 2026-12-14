import type { InterfaceItem, RecordView } from '../../../../shared/api/generated/types.gen';
import { valuesOf } from '../../../foundation/records';

/** 정의서가 한 번에 받는 줄 수(서버 목록 쪽 상한과 같다) */
export const DOC_PAGE = 100;

/**
 * 「묶음 없음」 절이 읽을 쪽 — 경로 목록은 묶음 차례로 오고 묶음이 빈 경로는 맨 뒤에 온다.
 * 그래서 끝의 `untagged`건이 든 쪽만 읽는다(한 절에 실을 상한이 100줄이라 많아야 두 쪽).
 */
export function untaggedPages(
  total: number,
  untagged: number,
  size = DOC_PAGE,
): { first: number; second: number | null } {
  const start = Math.max(0, total - untagged);
  const first = Math.floor(start / size) + 1;
  const lastNeeded = Math.min(total, start + size);
  const second = lastNeeded > first * size ? first + 1 : null;
  return { first, second };
}

/** 받은 쪽들에서 묶음이 빈 경로만 남긴다(상한까지) */
export function untaggedItems(
  pages: ReadonlyArray<readonly InterfaceItem[] | undefined>,
  limit = DOC_PAGE,
): InterfaceItem[] {
  const seen = new Set<string>();
  const items: InterfaceItem[] = [];
  for (const page of pages)
    for (const item of page ?? [])
      if (!item.tag?.trim() && !seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
  return items.slice(0, limit);
}

/** 빈 값은 「미정」 */
export const orUndecided = (value: unknown): string => {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() ? value : '미정';
};

/** 기록 값 하나(글자) — 없으면 빈 글자 */
export const valueText = (record: RecordView, key: string): string => {
  const found = valuesOf(record)[key];
  return typeof found === 'string' || typeof found === 'number' ? String(found) : '';
};

/** 한 외부 연계의 전문 항목 — 차례대로 */
export function messageFieldsOf(
  all: readonly RecordView[] | undefined,
  externalId: string,
): RecordView[] {
  const order = (record: RecordView) => Number(valuesOf(record)['exf.order'] ?? 0);
  return (all ?? [])
    .filter((record) => valueText(record, 'exf.ext') === externalId)
    .sort((a, b) => order(a) - order(b) || a.no.localeCompare(b.no));
}
