/**
 * 컬럼의 유일 키(AK) 표기 — 키 · 제약의 「유일 키」 줄에서 계산한다(컬럼에 따로 적는 칸이 없다).
 * 표기는 컬럼 정의서 관행대로 「AK_유일 키 순번-컬럼 순서」(예: AK_1-01). 유일 키 순번은 제약 번호 차례, 컬럼 순서는 그 제약의 컬럼 줄 차례.
 * 한 컬럼이 유일 키 여럿에 들면 「, 」로 잇고, 들지 않으면 빈 글.
 */
import type { ConstraintRecord } from './data-design';

export function uniqueKeyMarks(constraints: readonly ConstraintRecord[]): Map<string, string> {
  const marks = new Map<string, string[]>();
  const uniques = constraints
    .filter((item) => item.field_values?.['tcn.kind'] === '유일 키')
    .sort((a, b) => a.no.localeCompare(b.no));
  uniques.forEach((item, keyIndex) => {
    const lines = (item.field_values?.tcnc_lines ?? []) as { 'tcc.col'?: string }[];
    lines.forEach((line, columnIndex) => {
      const column = line['tcc.col'];
      if (!column) return;
      const mark = `AK_${keyIndex + 1}-${String(columnIndex + 1).padStart(2, '0')}`;
      marks.set(column, [...(marks.get(column) ?? []), mark]);
    });
  });
  return new Map([...marks].map(([column, list]) => [column, list.join(', ')]));
}
