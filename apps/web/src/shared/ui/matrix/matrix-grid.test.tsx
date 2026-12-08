import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { MatrixGrid, type MatrixColumn, type MatrixMark, type MatrixRow } from './matrix-grid';

const ROWS: MatrixRow[] = [
  { key: 'view', header: '주문 보기', sub: 'P-ORDER-VIEW' },
  { key: 'cancel', header: '주문 취소', sub: 'P-ORDER-CANCEL', badges: ['사람만'] },
];
const GROUPS = [
  {
    label: '서비스',
    columns: [
      { key: 'admin', header: '관리자' },
      { key: 'agent', header: '상담원' },
    ],
  },
];
const MARKS: Record<string, MatrixMark> = {
  'view:admin': { symbol: '●', text: '예', tone: 'positive' },
  'view:agent': { symbol: '●', text: '예', tone: 'positive' },
  'cancel:admin': { symbol: '●', text: '예', tone: 'positive' },
  'cancel:agent': { symbol: '◐', text: '조건', tone: 'warning', detail: <p>본인 담당 주문만</p> },
};
const mark = (row: MatrixRow, column: MatrixColumn): MatrixMark =>
  MARKS[row.key + ':' + column.key] ?? { symbol: '', text: '빈 칸 — 기본 거부', tone: 'empty' };

function grid() {
  render(
    <MatrixGrid
      label="역할 × 행위 표"
      rowHeader="행위"
      rows={ROWS}
      groups={GROUPS}
      mark={mark}
      rowDetail={(row) => <p>{row.header} 쓰는 곳</p>}
    />,
  );
  return screen.getByRole('grid', { name: '역할 × 행위 표' });
}

describe('행렬', () => {
  test('칸은 기호만이 아니라 글로도 읽힌다 · 묶음 머리와 열 머리', () => {
    const table = grid();
    expect(within(table).getByRole('columnheader', { name: '서비스' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: '상담원' })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: /주문 취소/ })).toHaveTextContent('사람만');
    expect(within(table).getByLabelText('주문 취소 · 상담원: 조건')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    // 펼칠 것이 없는 칸은 펼침 표시가 없다
    expect(within(table).getByLabelText('주문 보기 · 관리자: 예')).not.toHaveAttribute(
      'aria-expanded',
    );
  });

  test('화살표 · Home · End로 칸을 옮기고 Enter로 그 칸만 펼친다', () => {
    const table = grid();
    const first = within(table).getByRole('rowheader', { name: /주문 보기/ });
    expect(first).toHaveAttribute('tabindex', '0');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    const second = within(table).getByRole('rowheader', { name: /주문 취소/ });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: 'End' });
    const cell = within(table).getByLabelText('주문 취소 · 상담원: 조건');
    expect(cell).toHaveFocus();
    fireEvent.keyDown(cell, { key: 'Enter' });
    expect(cell).toHaveAttribute('aria-expanded', 'true');
    expect(within(table).getByText('본인 담당 주문만')).toBeInTheDocument();
    fireEvent.keyDown(cell, { key: ' ' });
    expect(within(table).queryByText('본인 담당 주문만')).toBeNull();
    fireEvent.keyDown(cell, { key: 'Home' });
    expect(second).toHaveFocus();
  });

  test('고른 칸의 줄 머리 · 열 머리를 강조하고, 행렬을 떠나면 강조를 거둔다', () => {
    const table = grid();
    const head = within(table).getByRole('rowheader', { name: /주문 취소/ });
    expect(head).not.toHaveAttribute('data-current');
    const cell = within(table).getByLabelText('주문 취소 · 상담원: 조건');
    fireEvent.focus(cell);
    fireEvent.click(cell);
    expect(head).toHaveAttribute('data-current', 'true');
    expect(within(table).getByRole('columnheader', { name: '상담원' })).toHaveAttribute(
      'data-current',
      'true',
    );
    expect(within(table).getByRole('columnheader', { name: '관리자' })).not.toHaveAttribute(
      'data-current',
    );
    fireEvent.blur(cell, { relatedTarget: document.body });
    expect(head).not.toHaveAttribute('data-current');
  });

  test('줄 머리를 누르면 그 줄 아래에 줄의 내용이 열리고 다시 누르면 닫힌다', () => {
    const table = grid();
    const head = within(table).getByRole('rowheader', { name: /주문 보기/ });
    fireEvent.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(within(table).getByText('주문 보기 쓰는 곳')).toBeInTheDocument();
    fireEvent.click(head);
    expect(within(table).queryByText('주문 보기 쓰는 곳')).toBeNull();
  });

  test('좁은 폭 꼴은 줄마다 카드 — 누른 줄만 열마다 한 줄로 편다', () => {
    grid();
    const list = screen.getByRole('list', { name: '역할 × 행위 표' });
    const card = within(list).getByRole('button', { name: /주문 취소/ });
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-expanded', 'true');
    expect(within(list).getAllByText('본인 담당 주문만').length).toBe(1);
  });
});
