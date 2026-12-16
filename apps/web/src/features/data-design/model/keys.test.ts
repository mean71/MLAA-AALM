import { describe, expect, it } from 'vitest';

import type { ConstraintRecord } from './data-design';
import { uniqueKeyMarks } from './keys';

const constraint = (no: string, kind: string, columns: string[]): ConstraintRecord =>
  ({
    id: no,
    no,
    title: no,
    version: 1,
    state: '초안',
    field_values: { 'tcn.kind': kind, tcnc_lines: columns.map((col) => ({ 'tcc.col': col })) },
  }) as ConstraintRecord;

describe('[0048] 컬럼의 유일(AK) — 유일 키 줄에서 계산', () => {
  it('유일 키 순번(제약 번호 차례)과 컬럼 순서로 AK_n-nn, 여럿이면 잇고 기본 키 · CHECK는 세지 않는다', () => {
    const marks = uniqueKeyMarks([
      constraint('TCN-0003', '유일 키', ['b']),
      constraint('TCN-0001', '기본 키', ['a']),
      constraint('TCN-0002', '유일 키', ['b', 'c']),
      constraint('TCN-0004', 'CHECK', []),
    ]);
    expect(marks.get('b')).toBe('AK_1-01, AK_2-01');
    expect(marks.get('c')).toBe('AK_1-02');
    expect(marks.has('a')).toBe(false);
  });
});
