import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import type { ColumnSides } from '../model/data-design';
import { ErdBoxBody, erdBoxSize, visibleRows } from './erd-box';

const node = { id: 't1', label: '주문', kind: '테이블', band: '판매' };
const rows: ColumnSides[] = [
  { key: 'PK', logical: '주문 번호', domain: '번호', physical: 'order_no', type: 'bigint' },
  { key: 'FK', logical: '고객 번호', domain: '번호', physical: 'customer_no', type: 'bigint' },
  { key: '', logical: '—', domain: '—', physical: 'created_by', type: 'varchar(40)' },
];

describe('ERD 상자', () => {
  test('이름만 — 머리만(높이 40)', () => {
    expect(erdBoxSize(node, rows, '논리', '이름만').h).toBe(40);
  });

  test('줄 수만큼 18씩 — 논리 모델은 그 모델에 없는 컬럼을 뺀다', () => {
    expect(visibleRows(rows, '논리')).toHaveLength(2);
    expect(erdBoxSize(node, rows, '논리', '전체').h).toBe(40 + 2 * 18 + 8);
    expect(erdBoxSize(node, rows, '물리', '전체').h).toBe(40 + 3 * 18 + 8);
  });

  test('폭 — 96 이상, 하나는 240 · 둘 다는 360까지', () => {
    const long = [{ ...rows[0], logical: '아주 긴 논리 이름'.repeat(6) }];
    expect(erdBoxSize(node, long, '논리', '키').w).toBe(240);
    expect(erdBoxSize(node, long, '둘다', '키').w).toBe(360);
    expect(erdBoxSize(node, [], '논리', '키').w).toBeGreaterThanOrEqual(96);
  });

  test('물리 이름 미정 표지 — 한 줄 더', () => {
    expect(erdBoxSize({ ...node, mark: '물리 이름 미정' }, [], '물리', '이름만').h).toBe(58);
  });

  test('둘 다 — 줄마다 다섯 칸', () => {
    const { container } = render(
      <ErdBoxBody node={node} rows={rows} mode="둘다" level="전체" detail="full" />,
    );
    const first = [...container.querySelectorAll('.contents')][0];
    expect([...first.children].map((c) => c.textContent)).toEqual([
      'PK',
      '주문 번호',
      '번호',
      'order_no',
      'bigint',
    ]);
  });

  test('빈 응답에서도 깨지지 않음 — 줄 없음', () => {
    const { container } = render(
      <ErdBoxBody node={node} rows={undefined} mode="논리" level="키" detail="full" />,
    );
    expect(container.querySelectorAll('.contents')).toHaveLength(0);
  });
});
