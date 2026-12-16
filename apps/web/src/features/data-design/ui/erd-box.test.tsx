import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import type { ColumnRecord } from '../model/data-design';
import { ErdBoxBody, ErdBoxHead, erdBoxLayout, erdRows, visibleRows, type ErdRow } from './erd-box';

const node = { id: 't1', key: 'TBL-01', label: '주문', kind: '테이블', band: '판매' };
const head = { logical: '주문', physical: 'orders' };
const rows: ErdRow[] = [
  {
    key: 'PK',
    logical: '주문 번호',
    domain: '번호',
    physical: 'order_no',
    type: 'bigint',
    optional: false,
  },
  {
    key: 'FK',
    logical: '고객 번호',
    domain: '번호',
    physical: 'customer_no',
    type: 'bigint',
    optional: false,
  },
  { key: '', logical: '메모', domain: '긴 글', physical: 'memo', type: 'text', optional: true },
  {
    key: '',
    logical: '—',
    domain: '—',
    physical: 'created_by',
    type: 'varchar(40)',
    optional: true,
  },
];

const column = (id: string, values: Record<string, unknown>, key_role?: string) =>
  ({
    id,
    no: id,
    field_values: { 'col.table': 't1', ...values },
    ...(key_role ? { key_role } : {}),
  }) as unknown as ColumnRecord;

describe('ERD 상자 — 표 모양', () => {
  test('줄 — 키 수준은 키 컬럼만, 없어도 되는 것은 필수 아님 · 기본 키 아님', () => {
    const columns = [
      column('c1', { 'col.lname': '번호', 'col.order': 1 }, 'PK'),
      column('c2', { 'col.lname': '메모', 'col.order': 2 }),
      column('c3', { 'col.lname': '이름', 'col.order': 3, 'col.notnull': true }),
    ];
    expect(
      erdRows(columns, '키')
        .get('t1')
        ?.map((r) => r.logical),
    ).toEqual(['번호']);
    const all = erdRows(columns, '전체').get('t1')!;
    expect(all.map((r) => r.optional)).toEqual([false, true, false]);
  });

  test('이름만 — 머리만(높이 49)', () => {
    expect(erdBoxLayout(node, head, rows, '논리', '이름만').h).toBe(49);
  });

  test('높이 — 머리 49 + 칸 머리 16 + 줄 18씩 + 3, 그 모델에 없는 컬럼은 뺀다', () => {
    expect(visibleRows(rows, '논리')).toHaveLength(3);
    expect(erdBoxLayout(node, head, rows, '논리', '전체').h).toBe(49 + 16 + 3 * 18 + 3);
    expect(erdBoxLayout(node, head, rows, '둘다', '전체').h).toBe(49 + 16 + 4 * 18 + 3);
  });

  test('둘 다 — 칸 다섯, 상자 폭은 칸 합 이상', () => {
    const layout = erdBoxLayout(node, head, rows, '둘다', '전체');
    expect(layout.cols).toHaveLength(5);
    expect(layout.w).toBeGreaterThanOrEqual(layout.cols.reduce((a, b) => a + b, 0));
  });

  test('둘 다 — 칸 머리 「속성 · 도메인 · 컬럼 · 타입」과 줄마다 다섯 칸', () => {
    const layout = erdBoxLayout(node, head, rows, '둘다', '전체');
    const { container } = render(
      <ErdBoxBody node={node} layout={layout} mode="둘다" detail="full" />,
    );
    expect(container.textContent).toContain('속성도메인컬럼타입');
    const first = container.querySelector('[data-erd-row]')!;
    expect([...first.children].map((c) => c.textContent)).toEqual([
      'PK',
      '주문 번호',
      '번호',
      'order_no',
      'bigint',
    ]);
    const memo = container.querySelectorAll('[data-erd-row]')[2];
    expect(memo.children[1].textContent).toBe('메모 ?');
  });

  test('둘 다 머리 — 왼쪽 논리 · 오른쪽 물리, 물리 이름이 없으면 「물리 이름 미정」', () => {
    const layout = erdBoxLayout(node, head, rows, '둘다', '키');
    const { container, rerender } = render(
      <ErdBoxHead node={node} head={head} layout={layout} mode="둘다" />,
    );
    expect(container.textContent).toBe('주문orders');
    rerender(
      <ErdBoxHead
        node={node}
        head={{ logical: '주문', physical: '' }}
        layout={layout}
        mode="둘다"
      />,
    );
    expect(container.textContent).toBe('주문물리 이름 미정');
  });

  test('빈 응답에서도 깨지지 않음 — 줄 없음', () => {
    const layout = erdBoxLayout(node, head, undefined, '논리', '키');
    const { container } = render(
      <ErdBoxBody node={node} layout={layout} mode="논리" detail="full" />,
    );
    expect(container.querySelectorAll('[data-erd-row]')).toHaveLength(0);
  });
});
